import { randomUUID } from "node:crypto";
import type { Browser, Page } from "@playwright/test";
import { DEVELOPMENT_INVITE_KEY, newInvite } from "../src/lib/groups/invite-tokens";
import { generateInviteToken } from "../src/lib/groups/invites";
import { expect, signIn, test, uniqueEmail } from "./auth";
import { countGroups, expireInvite, holdLock } from "./db";
import {
  addExpense,
  addPayment,
  createGroup,
  inviteLink,
  joinedMember,
  removeMember,
} from "./groups";

// Two requests at the same time, mostly leaving and a change to the balances: an open transaction
// stops the first request at a known point, and the second is sent while it waits.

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

/** Stops a request that revokes or replaces the invite link of the group. */
const holdInvite = (groupId: string) =>
  holdLock((query) => query`select 1 from group_invites where group_id = ${groupId} for update`);

/** Stops the deletion of the account `email` near its end, after it ended the memberships. */
const holdSessions = (email: string) =>
  holdLock(
    (query) => query`
      select 1 from sessions s join users u on u.id = s.user_id
      where u.email = ${email} for update of s`,
  );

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

for (const change of [
  { what: "an expense is being edited", link: "Edit Dinner", amount: "40.00", owe: "€5.00" },
  { what: "a payment is being edited", link: /^Edit payment/, amount: "10.00", owe: "€5.00" },
  { what: "an expense is being deleted", link: "Delete Dinner", owed: "€15.00" },
]) {
  test(`a settled member cannot leave while ${change.what}`, async ({
    page,
    browser,
    extraHTTPHeaders,
  }) => {
    const { id, email, member } = await groupOfTwo(page, browser, extraHTTPHeaders);
    await addExpense(page, { description: "Dinner", amount: "30.00" });
    await member.page.reload();
    await addPayment(member.page, { to: email, amount: "15.00" });
    await member.page.goto(`/groups/${id}/leave`);
    await page.reload();
    await page.getByRole("link", { name: change.link }).click();
    if (change.amount) await page.getByLabel("Amount (EUR)", { exact: true }).fill(change.amount);
    const submit = page.getByRole("button", {
      name: change.amount ? "Save changes" : "Delete expense",
    });
    await expect(submit).toBeVisible();

    const lock = await holdUser(email);
    try {
      await submit.click({ noWaitAfter: true });
      await stopped(lock, 1);
      await member.page.getByRole("button", { name: "Leave group" }).click({ noWaitAfter: true });
      await stoppedOrAt(lock, member.page, "/");
    } finally {
      await lock.release();
    }

    await expect(page).toHaveURL(`/groups/${id}`);
    const refusal = change.owe ? `You owe ${change.owe}.` : `You are owed ${change.owed}.`;
    await expect(member.page.getByText(refusal)).toBeVisible();
    const line = change.owe ? `owes ${change.owe}` : `is owed ${change.owed}`;
    await expect(balanceOf(page, member.email)).toContainText(line);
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

test("a member removed while deleting their account leaves their balance in the group", async ({
  page,
  browser,
  extraHTTPHeaders,
}) => {
  const { id, email, member } = await groupOfTwo(page, browser, extraHTTPHeaders);
  // Settled when they open the page; the balance comes before they confirm.
  await member.page.goto("/account/delete");
  await addExpense(page, { description: "Dinner", amount: "30.00" });
  await page.getByRole("link", { name: `Remove ${member.email}` }).click();

  const lock = await holdMembership(member.email);
  try {
    await page.getByRole("button", { name: "Remove member" }).click({ noWaitAfter: true });
    await stopped(lock, 1);
    await member.page
      .getByRole("button", { name: "Delete my account" })
      .click({ noWaitAfter: true });
    await stopped(lock, 2);
  } finally {
    await lock.release();
  }

  await expect(member.page).toHaveURL("/");
  await expect(page).toHaveURL(`/groups/${id}`);
  await page.reload();
  await expect(page.getByRole("region", { name: "Members" }).getByRole("listitem")).toHaveCount(1);
  await expect(balanceOf(page, "Deleted member")).toContainText("owes €15.00");
  await expect(balanceOf(page, email)).toContainText("is owed €15.00");
  await member.context.close();
});

test("a removed member who rejoins with a balance while deleting their account keeps it", async ({
  page,
  browser,
  extraHTTPHeaders,
}) => {
  const { id, name, member } = await groupOfTwo(page, browser, extraHTTPHeaders);
  await addExpense(page, { description: "Dinner", amount: "30.00" });
  await removeMember(page, member.email);
  await page.reload();
  await member.page.goto(await inviteLink(page));
  const deletion = await member.context.newPage();
  await deletion.goto("/account/delete");

  // Stops the join when it adds the membership.
  const lock = await holdLock((query) => query`select 1 from groups where id = ${id} for update`);
  try {
    await member.page.getByRole("button", { name: `Join ${name}` }).click({ noWaitAfter: true });
    await stopped(lock, 1);
    await deletion.getByRole("button", { name: "Delete my account" }).click({ noWaitAfter: true });
    await stopped(lock, 2);
  } finally {
    await lock.release();
  }

  await expect(member.page).toHaveURL(`/groups/${id}`);
  await expect(
    deletion.getByRole("heading", { level: 1, name: "You cannot delete your account yet" }),
  ).toBeVisible();
  await page.reload();
  await expect(balanceOf(page, member.email)).toContainText("owes €15.00");
  await expect(balanceOf(page, member.email)).not.toContainText("former member");
  await member.context.close();
});

test("joining a group while the own account is being deleted adds nobody", async ({
  page,
  browser,
  extraHTTPHeaders,
}) => {
  await signIn(page, uniqueEmail());
  const name = `Flat ${randomUUID().slice(0, 8)}`;
  await createGroup(page, name, "EUR");
  const link = await inviteLink(page);
  const context = await browser.newContext({ extraHTTPHeaders });
  const tab = await context.newPage();
  const email = uniqueEmail();
  await signIn(tab, email);
  await tab.goto(link);
  const deletion = await context.newPage();
  await deletion.goto("/account/delete");

  const lock = await holdSessions(email);
  try {
    await deletion.getByRole("button", { name: "Delete my account" }).click({ noWaitAfter: true });
    await stopped(lock, 1);
    await tab.getByRole("button", { name: `Join ${name}` }).click({ noWaitAfter: true });
    await stopped(lock, 2);
  } finally {
    await lock.release();
  }

  await expect(tab).toHaveURL(/\/sign-in\?next=%2Finvite%2F/);
  await expect(deletion).toHaveURL("/");
  await page.reload();
  await expect(page.getByRole("region", { name: "Members" }).getByRole("listitem")).toHaveCount(1);
  await context.close();
});

test("creating a group while the own account is being deleted creates nothing", async ({
  page,
  context,
}) => {
  const email = uniqueEmail();
  await signIn(page, email);
  const name = `Flat ${randomUUID().slice(0, 8)}`;
  await page.goto("/groups/new");
  await page.getByLabel("Name").fill(name);
  const deletion = await context.newPage();
  await deletion.goto("/account/delete");

  const lock = await holdSessions(email);
  try {
    await deletion.getByRole("button", { name: "Delete my account" }).click({ noWaitAfter: true });
    await stopped(lock, 1);
    await page.getByRole("button", { name: "Create group" }).click({ noWaitAfter: true });
    // Stopped too, or through to the page of the new group.
    await expect
      .poll(async () => !page.url().endsWith("/groups/new") || (await lock.waiting()) === 2)
      .toBe(true);
  } finally {
    await lock.release();
  }

  await expect(deletion).toHaveURL("/");
  await expect.poll(() => countGroups(name)).toBe(0);
  await expect(page).toHaveURL(/\/sign-in\?next=%2Fgroups%2Fnew$/);
});

/** Opens the invite page of `link` as a new user who has not joined yet. */
async function invitedUser(
  browser: Browser,
  extraHTTPHeaders: Record<string, string> | undefined,
  link: string,
) {
  const context = await browser.newContext({ extraHTTPHeaders });
  const page = await context.newPage();
  const email = uniqueEmail();
  await signIn(page, email);
  await page.goto(link);
  return { context, page, email };
}

const membersOf = (page: Page) =>
  page.getByRole("region", { name: "Members" }).getByRole("listitem");

test("a member who sends the old link again while being removed stays out", async ({
  page,
  browser,
  extraHTTPHeaders,
}) => {
  await signIn(page, uniqueEmail());
  const name = `Flat ${randomUUID().slice(0, 8)}`;
  const id = await createGroup(page, name, "EUR");
  const link = await inviteLink(page);
  // Two tabs with the join button; the first one joins.
  const member = await invitedUser(browser, extraHTTPHeaders, link);
  const tab = await member.context.newPage();
  await tab.goto(link);
  await member.page.getByRole("button", { name: `Join ${name}` }).click();
  await expect(member.page).toHaveURL(`/groups/${id}`);
  await page.reload();
  await page.getByRole("link", { name: `Remove ${member.email}` }).click();

  const lock = await holdMembership(member.email);
  try {
    await page.getByRole("button", { name: "Remove member" }).click({ noWaitAfter: true });
    await stopped(lock, 1);
    await tab.getByRole("button", { name: `Join ${name}` }).click({ noWaitAfter: true });
    await stoppedOrAt(lock, tab, `/groups/${id}`);
  } finally {
    await lock.release();
  }

  await expect(
    tab.getByRole("heading", { level: 1, name: "This invite link is not valid" }),
  ).toBeVisible();
  await expect(page).toHaveURL(`/groups/${id}`);
  await expect(membersOf(page)).toHaveCount(1);
  await member.context.close();
});

test("a removal waits for someone who is joining, and both go through", async ({
  page,
  browser,
  extraHTTPHeaders,
}) => {
  const { id, name, member } = await groupOfTwo(page, browser, extraHTTPHeaders);
  const link = await inviteLink(page);
  const joiner = await invitedUser(browser, extraHTTPHeaders, link);
  await page.getByRole("link", { name: `Remove ${member.email}` }).click();

  // Stops the join when it inserts the membership, with the invite locked.
  const lock = await holdLock((query) => query`select 1 from groups where id = ${id} for update`);
  try {
    await joiner.page.getByRole("button", { name: `Join ${name}` }).click({ noWaitAfter: true });
    await stopped(lock, 1);
    await page.getByRole("button", { name: "Remove member" }).click({ noWaitAfter: true });
    await stopped(lock, 2);
  } finally {
    await lock.release();
  }

  await expect(joiner.page).toHaveURL(`/groups/${id}`);
  await expect(page).toHaveURL(`/groups/${id}`);
  await expect(membersOf(page)).toHaveCount(2);
  await expect(membersOf(page).filter({ hasText: joiner.email })).toHaveCount(1);
  expect(await inviteLink(page)).not.toBe(link);
  await joiner.context.close();
  await member.context.close();
});

test("a removal also replaces a link that the member is just getting for an expired one", async ({
  page,
  browser,
  extraHTTPHeaders,
}) => {
  const { id, member } = await groupOfTwo(page, browser, extraHTTPHeaders);
  await expireInvite(await inviteLink(page));

  const lock = await holdInvite(id);
  const reloaded = member.page.reload();
  let removed: Promise<void>;
  try {
    await stopped(lock, 1);
    removed = removeMember(page, member.email);
    await stopped(lock, 2);
  } finally {
    await lock.release();
  }
  await Promise.all([reloaded, removed]);

  const seen = await inviteLink(member.page);
  expect(await inviteLink(page)).not.toBe(seen);
  await member.page.goto(seen);
  await expect(
    member.page.getByRole("heading", { level: 1, name: "This invite link is not valid" }),
  ).toBeVisible();
  await member.context.close();
});

test("a revocation also replaces a link that is just being made for an expired one", async ({
  page,
}) => {
  await signIn(page, uniqueEmail());
  const id = await createGroup(page, `Flat ${randomUUID().slice(0, 8)}`, "EUR");
  const expired = await inviteLink(page);
  await expireInvite(expired);
  const tab = await page.context().newPage();

  const lock = await holdInvite(id);
  const loaded = tab.goto(`/groups/${id}`);
  try {
    await stopped(lock, 1);
    await page.getByRole("button", { name: "Revoke link" }).click({ noWaitAfter: true });
    await stopped(lock, 2);
  } finally {
    await lock.release();
  }
  await loaded;
  await expect(page.getByLabel("Invite link")).not.toHaveValue(expired);

  const seen = await inviteLink(tab);
  await page.reload();
  expect(await inviteLink(page)).not.toBe(seen);
});

test("a member removed while their group page loads never gets the new link", async ({
  page,
  browser,
  extraHTTPHeaders,
}) => {
  const { id, member } = await groupOfTwo(page, browser, extraHTTPHeaders);
  const token = generateInviteToken();
  const invite = newInvite(token, DEVELOPMENT_INVITE_KEY);

  // Stops the page after its membership check, when it reads the link; only a table lock stops a
  // read. It stops other tests' requests for a moment too, so there can be more than one waiting.
  const lock = await holdLock((query) => query`lock table group_invites in access exclusive mode`);
  const loaded = member.page.goto(`/groups/${id}`);
  try {
    await expect.poll(lock.waiting).toBeGreaterThan(0);
    // The writes of a removal, which could not run itself while the table is locked.
    await lock.query`update group_invites set revoked_at = now() where group_id = ${id}`;
    await lock.query`
      insert into group_invites (group_id, token_hash, token_encrypted, expires_at)
      values (${id}, ${invite.tokenHash}, ${invite.tokenEncrypted}, ${invite.expiresAt})`;
    await lock.query`
      delete from group_members using users
      where group_id = ${id} and user_id = users.id and email = ${member.email}`;
  } finally {
    await lock.release();
  }
  await loaded;

  await expect(
    member.page.getByRole("heading", { level: 1, name: "Page not found" }),
  ).toBeVisible();
  expect(await member.page.content()).not.toContain(token);
  await page.reload();
  expect(await inviteLink(page)).toContain(token);
  await member.context.close();
});

test("joining, deleting the same account and a removal at once do not block each other", async ({
  page,
  browser,
  extraHTTPHeaders,
}) => {
  await signIn(page, uniqueEmail());
  const groups: { id: string; name: string; link: string }[] = [];
  for (let i = 0; i < 2; i++) {
    const name = `Flat ${randomUUID().slice(0, 8)}`;
    const id = await createGroup(page, name, "EUR");
    groups.push({ id, name, link: await inviteLink(page) });
  }
  // A deletion locks the groups in id order: it holds the account and waits for the first group,
  // while the removal has the second one.
  const [first, second] = groups.toSorted((a, b) => (a.id < b.id ? -1 : 1)) as [
    (typeof groups)[0],
    (typeof groups)[0],
  ];
  const member = await invitedUser(browser, extraHTTPHeaders, second.link);
  const deletion = await member.context.newPage();
  for (const { id, name, link } of groups) {
    await deletion.goto(link);
    await deletion.getByRole("button", { name: `Join ${name}` }).click();
    await expect(deletion).toHaveURL(`/groups/${id}`);
  }
  await deletion.goto("/account/delete");
  await page.goto(`/groups/${second.id}`);
  await page.getByRole("link", { name: `Remove ${member.email}` }).click();

  const lock = await holdLock(
    (query) => query`select pg_advisory_xact_lock(3, hashtext(${first.id}))`,
  );
  try {
    await deletion.getByRole("button", { name: "Delete my account" }).click({ noWaitAfter: true });
    await stopped(lock, 1);
    await member.page
      .getByRole("button", { name: `Join ${second.name}` })
      .click({ noWaitAfter: true });
    await stopped(lock, 2);
    await page.getByRole("button", { name: "Remove member" }).click({ noWaitAfter: true });
    // Through, or stopped as well when the join holds the invite.
    await expect
      .poll(
        async () =>
          new URL(page.url()).pathname === `/groups/${second.id}` || (await lock.waiting()) === 3,
      )
      .toBe(true);
  } finally {
    await lock.release();
  }

  await expect(page).toHaveURL(`/groups/${second.id}`);
  await expect(deletion).toHaveURL("/");
  await expect(
    member.page.getByRole("heading", { level: 1, name: "This invite link is not valid" }),
  ).toBeVisible();
  await page.reload();
  await expect(membersOf(page)).toHaveCount(1);
  await member.context.close();
});
