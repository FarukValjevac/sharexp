import { randomUUID } from "node:crypto";
import type { Browser, Page } from "@playwright/test";
import { expect, signIn, test, uniqueEmail } from "./auth";
import { holdLock } from "./db";
import { addExpense, addPayment, createGroup, inviteLink, joinedMember } from "./groups";

// Leaving and a change to the balances at the same time: an open transaction stops the first request
// at a known point, and the second is sent while it waits.

type Lock = Awaited<ReturnType<typeof holdLock>>;

const balanceOf = (page: Page, email: string) =>
  page.getByRole("region", { name: "Balances" }).getByRole("listitem").filter({ hasText: email });

/** A EUR group of the user on `page` and one more member, both on the group page. */
async function groupOfTwo(page: Page, browser: Browser, headers?: Record<string, string>) {
  const email = uniqueEmail();
  await signIn(page, email);
  const name = `Flat ${randomUUID().slice(0, 8)}`;
  const id = await createGroup(page, name, "EUR");
  const member = await joinedMember(browser, headers, await inviteLink(page), name);
  await page.reload();
  return { id, name, email, member };
}

/** Stops a request that deletes the membership of `email`, after its checks. */
const holdMembership = (email: string) =>
  holdLock(
    (query) => query`
      select 1 from group_members m join users u on u.id = m.user_id
      where u.email = ${email} for update of m`,
  );

/** Stops a request that inserts a row pointing at the user `email`, after its checks. */
const holdUser = (email: string) =>
  holdLock((query) => query`select 1 from users where email = ${email} for update`);

const stopped = (lock: Lock, count: number) => expect.poll(lock.waiting).toBe(count);

/** Waits until the second request is stopped too, or has got through to `url`. */
const stoppedOrAt = (lock: Lock, page: Page, url: string) =>
  expect
    .poll(async () => new URL(page.url()).pathname === url || (await lock.waiting()) === 2)
    .toBe(true);

test("an expense saved while a participant is leaving is refused", async ({
  page,
  browser,
  extraHTTPHeaders,
}) => {
  const { id, member } = await groupOfTwo(page, browser, extraHTTPHeaders);
  await page.goto(`/groups/${id}/expenses/new`);
  await page.getByLabel("Description").fill("Dinner");
  await page.getByLabel(/^Amount \([A-Z]{3}\)$/).fill("30.00");
  await member.page.goto(`/groups/${id}/leave`);

  const lock = await holdMembership(member.email);
  try {
    await member.page.getByRole("button", { name: "Leave group" }).click({ noWaitAfter: true });
    await stopped(lock, 1);
    await page.getByRole("button", { name: "Add expense" }).click({ noWaitAfter: true });
    await stoppedOrAt(lock, page, `/groups/${id}`);
  } finally {
    await lock.release();
  }

  await expect(member.page).toHaveURL("/");
  await expect(page.getByText("Choose only members of the group.")).toBeVisible();
  await page.goto(`/groups/${id}`);
  await expect(page.getByText("Dinner")).toHaveCount(0);
  await expect(balanceOf(page, member.email)).toHaveCount(0);
  await member.context.close();
});

for (const kind of ["an expense", "a payment"] as const) {
  test(`a member cannot leave while ${kind} with them is being saved`, async ({
    page,
    browser,
    extraHTTPHeaders,
  }) => {
    const { id, name, email, member } = await groupOfTwo(page, browser, extraHTTPHeaders);
    await member.page.goto(`/groups/${id}/leave`);

    const lock = await holdUser(email);
    const saved = (
      kind === "an expense"
        ? addExpense(page, { description: "Dinner", amount: "30.00" })
        : addPayment(page, { to: member.email, amount: "15.00" })
    ).then(
      () => null,
      (error: unknown) => error,
    );
    try {
      await stopped(lock, 1);
      await member.page.getByRole("button", { name: "Leave group" }).click({ noWaitAfter: true });
      await stoppedOrAt(lock, member.page, "/");
    } finally {
      await lock.release();
    }

    expect(await saved).toBeNull();
    await expect(
      member.page.getByRole("heading", { level: 1, name: `You cannot leave ${name}` }),
    ).toBeVisible();
    await expect(
      member.page.getByText("You owe €15.00. You can leave once your balance is zero."),
    ).toBeVisible();
    await page.reload();
    await expect(balanceOf(page, member.email)).toContainText("owes €15.00");
    await expect(balanceOf(page, member.email)).not.toContainText("former member");
    await member.context.close();
  });
}

test("a member who is leaving cannot delete a payment from a second tab", async ({
  page,
  browser,
  extraHTTPHeaders,
}) => {
  const { id, email, member } = await groupOfTwo(page, browser, extraHTTPHeaders);
  await addExpense(page, { description: "Dinner", amount: "30.00" });
  await member.page.reload();
  await addPayment(member.page, { to: email, amount: "15.00" });
  const tab = await member.context.newPage();
  await tab.goto(`/groups/${id}`);
  await tab.getByRole("link", { name: /^Delete payment/ }).click();
  await member.page.goto(`/groups/${id}/leave`);

  const lock = await holdMembership(member.email);
  try {
    await member.page.getByRole("button", { name: "Leave group" }).click({ noWaitAfter: true });
    await stopped(lock, 1);
    await tab.getByRole("button", { name: "Delete payment" }).click({ noWaitAfter: true });
    await stoppedOrAt(lock, tab, `/groups/${id}`);
  } finally {
    await lock.release();
  }

  await expect(member.page).toHaveURL("/");
  await expect(tab.getByRole("heading", { level: 1, name: "Page not found" })).toBeVisible();
  await page.reload();
  await expect(balanceOf(page, member.email)).toHaveCount(0);
  await expect(balanceOf(page, email)).toContainText("settled");
  await member.context.close();
});

test("deleting an account does not block an expense that names the user while it waits", async ({
  page,
  browser,
  extraHTTPHeaders,
}) => {
  const { id, member } = await groupOfTwo(page, browser, extraHTTPHeaders);
  await member.page.goto("/account/delete");

  // Holds the group's lock, as a request saving an expense does.
  const lock = await holdLock((query) => query`select pg_advisory_xact_lock(3, hashtext(${id}))`);
  try {
    await member.page
      .getByRole("button", { name: "Delete my account" })
      .click({ noWaitAfter: true });
    await stopped(lock, 1);
    // The row lock an insert naming this user takes. If it had to wait, both would wait forever.
    const rows = await lock.query`
      select 1 from users where email = ${member.email} for key share nowait`;
    expect(rows).toHaveLength(1);
  } finally {
    await lock.release();
  }
  await expect(member.page).toHaveURL("/");
  await member.context.close();
});
