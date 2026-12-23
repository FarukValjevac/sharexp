import { randomUUID } from "node:crypto";
import type { Page } from "@playwright/test";
import { expect, signIn, test, uniqueEmail } from "./auth";
import {
  addExpense,
  addPayment,
  createGroup,
  inviteLink,
  joinedMember,
  removeMember,
} from "./groups";

const entries = (page: Page, region: string) =>
  page.getByRole("region", { name: region }).getByRole("listitem");

/** Revokes the invite link on the open group page and waits for the new one. */
async function revokeInvite(page: Page): Promise<void> {
  const before = await inviteLink(page);
  await page.getByRole("button", { name: "Revoke link" }).click();
  await expect(page.getByLabel("Invite link")).not.toHaveValue(before);
}

test("the feed shows joins, leaves, removals, revoked invites, expenses and payments, newest first", async ({
  page,
  browser,
  extraHTTPHeaders,
}) => {
  const alice = uniqueEmail();
  await signIn(page, alice);
  const name = `Feed ${randomUUID().slice(0, 8)}`;
  const id = await createGroup(page, name, "EUR");
  const link = await inviteLink(page);
  const bob = await joinedMember(browser, extraHTTPHeaders, link, name);
  const carol = await joinedMember(browser, extraHTTPHeaders, link, name);
  const dave = await joinedMember(browser, extraHTTPHeaders, link, name);

  // Carol leaves on her own.
  await carol.page.getByRole("link", { name: "Leave group" }).click();
  await carol.page.getByRole("button", { name: "Leave group" }).click();
  await expect(carol.page).toHaveURL("/");

  // Alice removes Dave, which revokes the link too, revokes it again, adds an expense and records a payment.
  await page.reload();
  await removeMember(page, dave.email);
  await revokeInvite(page);
  await addExpense(page, { description: "Dinner", amount: "30.00" });
  await addPayment(page, { to: bob.email, amount: "5.00" });

  const removed = `${alice} removed ${dave.email} from the group`;
  const removalEntry = new RegExp(`${removed}|${alice} revoked the invite link`);
  const expected = [
    `${alice} recorded a payment: ${alice} paid ${bob.email} €5.00`,
    `${alice} added Dinner (€30.00)`,
    `${alice} revoked the invite link`,
    // One step, so both have the same time and either can come first.
    removalEntry,
    removalEntry,
    `${carol.email} left the group`,
    `${dave.email} joined the group`,
    `${carol.email} joined the group`,
    `${bob.email} joined the group`,
    `${alice} joined the group`,
  ];

  // The group page previews the latest entries and links to the full feed.
  await expect(entries(page, "Activity")).toHaveCount(expected.length);
  await expect(entries(page, "Activity").filter({ hasText: removed })).toHaveCount(1);
  for (const [index, text] of expected.entries()) {
    await expect(entries(page, "Activity").nth(index)).toContainText(text);
  }
  await page.getByRole("link", { name: "All activity" }).click();
  await expect(page).toHaveURL(`/groups/${id}/activity`);
  await expect(page.getByRole("heading", { level: 1, name: "Activity" })).toBeVisible();

  // The other member sees the same feed, every entry with its time, and no further pages.
  await bob.page.goto(`/groups/${id}/activity`);
  for (const feed of [page, bob.page]) {
    const items = entries(feed, "Latest entries");
    await expect(items).toHaveCount(expected.length);
    for (const [index, text] of expected.entries()) {
      await expect(items.nth(index)).toContainText(text);
      await expect(items.nth(index).locator("time")).toHaveAttribute("datetime", /^\d{4}-/);
    }
    await expect(feed.getByRole("link", { name: "Older" })).toHaveCount(0);
  }

  for (const member of [bob, carol, dave]) await member.context.close();
});

test("the feed pages through more than 20 entries with an Older link", async ({ page }) => {
  const alice = uniqueEmail();
  await signIn(page, alice);
  const id = await createGroup(page, `Pages ${randomUUID().slice(0, 8)}`);
  // 1 join and 24 revoked links: 25 entries, a full page and 5 more.
  for (let i = 0; i < 24; i++) await revokeInvite(page);

  await page.goto(`/groups/${id}/activity`);
  const first = entries(page, "Latest entries");
  await expect(first).toHaveCount(20);
  await expect(first.first()).toContainText(`${alice} revoked the invite link`);
  await expect(page.getByRole("link", { name: "Newest" })).toHaveCount(0);
  const firstTimes = await first
    .locator("time")
    .evaluateAll((times) => times.map((time) => time.getAttribute("datetime")));

  await page.getByRole("link", { name: "Older" }).click();
  await expect(page).toHaveURL(new RegExp(`/groups/${id}/activity\\?before=\\d+_[0-9a-f-]{36}$`));
  const second = entries(page, "Older entries");
  await expect(second).toHaveCount(5);
  for (let i = 0; i < 4; i++) {
    await expect(second.nth(i)).toContainText(`${alice} revoked the invite link`);
  }
  await expect(second.nth(4)).toContainText(`${alice} joined the group`);
  await expect(page.getByRole("link", { name: "Older" })).toHaveCount(0);

  // The second page starts where the first ended: nothing repeated, nothing newer.
  const secondTimes = await second
    .locator("time")
    .evaluateAll((times) => times.map((time) => time.getAttribute("datetime")));
  expect(secondTimes[0]! <= firstTimes.at(-1)!).toBe(true);

  // A reload shows the same page; "Newest" goes back to the first.
  await page.reload();
  await expect(entries(page, "Older entries")).toHaveCount(5);
  await page.getByRole("link", { name: "Newest" }).click();
  await expect(page).toHaveURL(`/groups/${id}/activity`);
  await expect(entries(page, "Latest entries")).toHaveCount(20);

  // A malformed cursor shows the newest page instead of an error.
  const response = await page.goto(`/groups/${id}/activity?before=nonsense`);
  expect(response?.status()).toBe(200);
  await expect(entries(page, "Latest entries")).toHaveCount(20);
});

test("non-members get 404 and signed-out visitors are sent to sign in", async ({
  page,
  browser,
  extraHTTPHeaders,
}) => {
  await signIn(page, uniqueEmail());
  const id = await createGroup(page, `Private ${randomUUID().slice(0, 8)}`);
  await addExpense(page, { description: "Secret dinner", amount: "10.00" });
  const path = `/groups/${id}/activity`;

  const outsiderContext = await browser.newContext({ extraHTTPHeaders });
  const outsider = await outsiderContext.newPage();
  await signIn(outsider, uniqueEmail());
  expect((await outsider.goto(path))?.status()).toBe(404);
  await expect(outsider.getByText("Secret dinner")).toHaveCount(0);
  expect((await outsider.goto(`/groups/${randomUUID()}/activity`))?.status()).toBe(404);
  expect((await outsider.goto("/groups/not-a-group/activity"))?.status()).toBe(404);
  await outsiderContext.close();

  const signedOutContext = await browser.newContext({ extraHTTPHeaders });
  const signedOut = await signedOutContext.newPage();
  await signedOut.goto(path);
  await expect(signedOut).toHaveURL(/\/sign-in\?next=/);
  await expect(signedOut.getByText("Secret dinner")).toHaveCount(0);
  await signedOutContext.close();
});
