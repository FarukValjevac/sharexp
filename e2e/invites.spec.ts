import { randomBytes, randomUUID } from "node:crypto";
import type { Browser, Page } from "@playwright/test";
import { expect, requestLink, signIn, test, uniqueEmail } from "./auth";
import { connect, expireInvite, storedNext } from "./db";
import { createGroup, inviteLink, joinedMember } from "./groups";

/** A second browser with its own cookies (and the test's client address). */
async function otherBrowser(
  browser: Browser,
  extraHTTPHeaders: Record<string, string> | undefined,
) {
  const context = await browser.newContext({ extraHTTPHeaders });
  return { context, page: await context.newPage() };
}

const members = (page: Page) => page.getByRole("region", { name: "Members" }).getByRole("listitem");

test("a member copies the link; a signed-out visitor signs in through it and joins", async ({
  page,
  context,
  browser,
  extraHTTPHeaders,
}) => {
  await context.grantPermissions(["clipboard-read", "clipboard-write"]);
  const owner = uniqueEmail();
  await signIn(page, owner);
  const name = `Flat ${randomUUID().slice(0, 8)}`;
  const id = await createGroup(page, name);

  const link = await inviteLink(page);
  await page.getByRole("button", { name: "Copy link" }).click();
  await expect(page.getByRole("status").filter({ hasText: "Copied" })).toBeVisible();
  expect(await page.evaluate(() => navigator.clipboard.readText())).toBe(link);

  const guest = uniqueEmail();
  const other = await otherBrowser(browser, extraHTTPHeaders);
  const invitePath = new URL(link).pathname;
  await other.page.goto(link);
  await expect(other.page).toHaveURL(`/sign-in?next=${encodeURIComponent(invitePath)}`);

  const signInLink = await requestLink(other.page, guest);
  // Kept for after sign-in, but the database does not show the invite link.
  const next = await storedNext(guest);
  expect(next).toBeTruthy();
  expect(next).not.toContain(invitePath.split("/").at(-1));
  await other.page.goto(signInLink);
  await other.page.getByRole("button", { name: "Sign in" }).click();
  await expect(other.page).toHaveURL(invitePath);
  await expect(
    other.page.getByRole("heading", { level: 1, name: `Invitation to ${name}` }),
  ).toBeVisible();
  await other.page.getByRole("button", { name: `Join ${name}` }).click();

  await expect(other.page).toHaveURL(`/groups/${id}`);
  await expect(other.page.getByRole("heading", { level: 1, name })).toBeVisible();
  await expect(members(other.page)).toHaveCount(2);
  await expect(members(other.page).filter({ hasText: guest })).toContainText("you");
  // Any member sees the same link; only the creator can revoke it.
  expect(await inviteLink(other.page)).toBe(link);
  await expect(other.page.getByRole("button", { name: "Revoke link" })).toHaveCount(0);
  await expect(
    other.page.getByText("Only the creator of the group can revoke the link."),
  ).toBeVisible();

  await page.reload();
  await expect(members(page).filter({ hasText: guest })).toHaveCount(1);
  await other.context.close();
});

test("a signed-in user joins once; opening the link again goes straight to the group", async ({
  page,
  browser,
  extraHTTPHeaders,
}) => {
  await signIn(page, uniqueEmail());
  const name = `Trip ${randomUUID().slice(0, 8)}`;
  const id = await createGroup(page, name);
  const link = await inviteLink(page);

  // The creator is a member already.
  await page.goto(link);
  await expect(page).toHaveURL(`/groups/${id}`);

  const other = await otherBrowser(browser, extraHTTPHeaders);
  await signIn(other.page, uniqueEmail());
  await other.page.goto(link);
  await other.page.getByRole("button", { name: `Join ${name}` }).click();
  await expect(other.page).toHaveURL(`/groups/${id}`);
  await expect(members(other.page)).toHaveCount(2);

  await other.page.goto(link);
  await expect(other.page).toHaveURL(`/groups/${id}`);
  await expect(members(other.page)).toHaveCount(2);
  await other.context.close();
});

test("revoking makes a new link and the old one is not valid", async ({
  page,
  browser,
  extraHTTPHeaders,
}) => {
  await signIn(page, uniqueEmail());
  const name = `Club ${randomUUID().slice(0, 8)}`;
  const id = await createGroup(page, name);
  const oldLink = await inviteLink(page);

  // Keyboard: Tab to the revoke button and press Enter.
  const revoke = page.getByRole("button", { name: "Revoke link" });
  await page.getByRole("button", { name: "Copy link" }).focus();
  for (let i = 0; i < 5; i++) {
    await page.keyboard.press("Tab");
    if (await revoke.evaluate((el) => el === document.activeElement)) break;
  }
  await expect(revoke).toBeFocused();
  await page.keyboard.press("Enter");
  await expect(page.getByLabel("Invite link")).not.toHaveValue(oldLink);
  await expect(page).toHaveURL(`/groups/${id}`);
  const newLink = await inviteLink(page);

  const other = await otherBrowser(browser, extraHTTPHeaders);
  await signIn(other.page, uniqueEmail());
  await other.page.goto(oldLink);
  await expect(
    other.page.getByRole("heading", { level: 1, name: "This invite link is not valid" }),
  ).toBeVisible();
  await expect(other.page.getByText(name)).toHaveCount(0);

  await other.page.goto(newLink);
  await other.page.getByRole("button", { name: `Join ${name}` }).click();
  await expect(other.page).toHaveURL(`/groups/${id}`);
  await other.context.close();
});

test("an expired link lets no one in; members then see one fresh link", async ({
  page,
  browser,
  extraHTTPHeaders,
}) => {
  await signIn(page, uniqueEmail());
  const name = `Hike ${randomUUID().slice(0, 8)}`;
  const id = await createGroup(page, name);
  const oldLink = await inviteLink(page);
  const member = await joinedMember(browser, extraHTTPHeaders, oldLink, name);

  const notValid = (p: Page) =>
    p.getByRole("heading", { level: 1, name: "This invite link is not valid" });
  const guest = await otherBrowser(browser, extraHTTPHeaders);
  await signIn(guest.page, uniqueEmail());
  await guest.page.goto(oldLink);
  const join = guest.page.getByRole("button", { name: `Join ${name}` });
  await expect(join).toBeVisible();

  await expireInvite(oldLink);

  // Posted from the page opened before the expiry.
  await join.click();
  await expect(notValid(guest.page)).toBeVisible();
  await expect(guest.page.getByText("The link has expired")).toBeVisible();
  expect((await guest.page.goto(`/groups/${id}`))?.status()).toBe(404);
  // Refused for members and signed-out visitors too.
  await member.page.goto(oldLink);
  await expect(notValid(member.page)).toBeVisible();
  const visitor = await otherBrowser(browser, extraHTTPHeaders);
  await visitor.page.goto(oldLink);
  await expect(notValid(visitor.page)).toBeVisible();

  // Both members open the group page at once, several times each: one fresh link, no error.
  const responses = await Promise.all(
    [page, member.page, page, member.page, page, member.page].map((p) =>
      p.request.get(`/groups/${id}`),
    ),
  );
  expect(responses.map((response) => response.status())).toEqual(responses.map(() => 200));
  await member.page.goto(`/groups/${id}`);
  const newLink = await inviteLink(member.page);
  expect(newLink).not.toBe(oldLink);
  for (const response of responses) {
    expect(await response.text()).toContain(new URL(newLink).pathname);
  }
  await page.goto(`/groups/${id}/activity`);
  await expect(page.getByText("joined the group")).toHaveCount(2);
  await expect(page.getByText("revoked the invite link")).toHaveCount(0);

  await guest.page.goto(oldLink);
  await expect(notValid(guest.page)).toBeVisible();
  await guest.page.goto(newLink);
  await join.click();
  await expect(guest.page).toHaveURL(`/groups/${id}`);
  for (const { context } of [member, guest, visitor]) await context.close();
});

test("the database does not hold the link; one it cannot decrypt is replaced", async ({ page }) => {
  await signIn(page, uniqueEmail());
  const id = await createGroup(page, `Hike ${randomUUID().slice(0, 8)}`);
  const oldLink = await inviteLink(page);
  const sql = connect();
  try {
    const stored = () => sql<{ row: string; revoked: boolean }[]>`
      select i::text as row, revoked_at is not null as revoked
      from group_invites i where group_id = ${id} order by created_at`;
    const [invite] = await stored();
    expect(invite!.row).not.toContain(oldLink.split("/").at(-1));

    // As after a change of INVITE_KEY: the value is there, but not readable.
    await sql`update group_invites set token_encrypted = ${randomBytes(71).toString("base64")}
      where group_id = ${id}`;
    const responses = await Promise.all(
      Array.from({ length: 4 }, () => page.request.get(`/groups/${id}`)),
    );
    expect(responses.map((response) => response.status())).toEqual([200, 200, 200, 200]);
    await page.reload();
    const newLink = await inviteLink(page);
    expect(newLink).not.toBe(oldLink);
    await page.reload();
    expect(await inviteLink(page)).toBe(newLink);
    expect((await stored()).map(({ revoked }) => revoked)).toEqual([true, false]);
  } finally {
    await sql.end();
  }

  await page.goto(oldLink);
  await expect(
    page.getByRole("heading", { level: 1, name: "This invite link is not valid" }),
  ).toBeVisible();
  await page.goto(`/groups/${id}/activity`);
  await expect(page.getByText("joined the group")).toBeVisible();
  await expect(page.getByText("revoked the invite link")).toHaveCount(0);
});

test("the group page shows until when the link is valid, in English and German", async ({
  page,
  context,
  baseURL,
}) => {
  const in7Days = (locale: string) =>
    new Intl.DateTimeFormat(locale, {
      year: "numeric",
      month: "short",
      day: "numeric",
      hour: "numeric",
      minute: "2-digit",
      timeZoneName: "short",
    }).format(Date.now() + 7 * 24 * 60 * 60 * 1000);

  await signIn(page, uniqueEmail());
  // The minute may change while the group is created.
  const before = { en: in7Days("en"), de: in7Days("de") };
  await createGroup(page, `Boat ${randomUUID().slice(0, 8)}`);
  const after = { en: in7Days("en"), de: in7Days("de") };

  const expiry = page.locator("#invite-expiry");
  expect([before.en, after.en].map((date) => `Valid until ${date}.`)).toContain(
    (await expiry.innerText()).replace(" After that, this page shows a new link.", ""),
  );
  await context.addCookies([{ name: "NEXT_LOCALE", value: "de", url: baseURL! }]);
  await page.reload();
  expect([before.de, after.de].map((date) => `Gültig bis ${date}.`)).toContain(
    (await expiry.innerText()).replace(" Danach zeigt diese Seite einen neuen Link.", ""),
  );
});

test("unknown and malformed invite links are not valid", async ({ page }) => {
  for (const token of ["A".repeat(43), "not-a-token"]) {
    await page.goto(`/invite/${token}`);
    await expect(
      page.getByRole("heading", { level: 1, name: "This invite link is not valid" }),
    ).toBeVisible();
  }
});
