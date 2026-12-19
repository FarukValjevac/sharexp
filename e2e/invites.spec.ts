import { randomUUID } from "node:crypto";
import type { Browser, Page } from "@playwright/test";
import { expect, requestLink, signIn, test, uniqueEmail } from "./auth";
import { createGroup, inviteLink } from "./groups";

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

  await other.page.goto(await requestLink(other.page, guest));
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

test("unknown and malformed invite links are not valid", async ({ page }) => {
  for (const token of ["A".repeat(43), "not-a-token"]) {
    await page.goto(`/invite/${token}`);
    await expect(
      page.getByRole("heading", { level: 1, name: "This invite link is not valid" }),
    ).toBeVisible();
  }
});
