import { randomUUID } from "node:crypto";
import type postgres from "postgres";
import { expect, signIn, test, uniqueEmail } from "./auth";
import { connect, holdLock } from "./db";
import { addExpense, createGroup, inviteLink, joinedMember } from "./groups";

// What the database itself refuses, whoever writes: these tests go past the app's own checks.

const sql = connect();
test.afterAll(() => sql.end());

const WRONG_CURRENCY = {
  code: "23503",
  constraint_name: expect.stringMatching(/_group_currency_fk$/),
};
const WRONG_SUM = { code: "23514", constraint_name: "expenses_share_sum" };

type Query = postgres.Sql | postgres.TransactionSql;
type Ledger = Awaited<ReturnType<typeof newLedger>>;

async function insertExpense(query: Query, groupId: string, paidBy: string, currency = "EUR") {
  const [row] = await query<{ id: string }[]>`
    insert into expenses (group_id, description, amount_minor, currency, spent_on, original_amount_minor,
      original_currency, rate_date, from_per_eur, to_per_eur, paid_by, split_mode, created_by)
    values (${groupId}, 'Dinner', 1000, ${currency}, '2026-12-01', 1000,
      ${currency}, '2026-12-01', 1, 1, ${paidBy}, 'exact', ${paidBy})
    returning id`;
  return row!.id;
}

const insertShare = (query: Query, expenseId: string, userId: string, amount: number) =>
  query`insert into expense_shares (expense_id, user_id, amount_minor)
    values (${expenseId}, ${userId}, ${amount})`;

const insertPayment = (query: Query, { groupId, ann, ben }: Ledger, currency: string) =>
  query`insert into payments (group_id, from_user_id, to_user_id, amount_minor, currency, paid_on, created_by)
    values (${groupId}, ${ben}, ${ann}, 400, ${currency}, '2026-12-01', ${ben})`;

/** A EUR group with an expense of 10.00 that Ann (6.00) and Ben (4.00) share; Cem has no part. */
async function newLedger() {
  return sql.begin(async (tx) => {
    const users = await tx<{ id: string }[]>`
      insert into users (email) values (${uniqueEmail()}), (${uniqueEmail()}), (${uniqueEmail()})
      returning id`;
    const [ann, ben, cem] = users.map((user) => user.id) as [string, string, string];
    const [group] = await tx<{ id: string }[]>`
      insert into groups (name, currency, created_by) values ('Flat', 'EUR', ${ann}) returning id`;
    const groupId = group!.id;
    const expenseId = await insertExpense(tx, groupId, ann);
    await insertShare(tx, expenseId, ann, 600);
    await insertShare(tx, expenseId, ben, 400);
    return { groupId, expenseId, ann, ben, cem };
  });
}

/** The amount of the expense and its shares, largest first. */
async function stored(expenseId: string) {
  const [expense] = await sql`select amount_minor from expenses where id = ${expenseId}`;
  const shares = await sql`
    select amount_minor from expense_shares where expense_id = ${expenseId} order by amount_minor desc`;
  return {
    amount: expense?.amount_minor as number | undefined,
    shares: shares.map((share) => share.amount_minor as number),
  };
}

const wrongCurrency: Record<string, (tx: Query, ledger: Ledger) => Promise<unknown>> = {
  "adding an expense": async (tx, { groupId, ann }) => {
    await insertShare(tx, await insertExpense(tx, groupId, ann, "USD"), ann, 1000);
  },
  "changing an expense": (tx, { expenseId }) =>
    tx`update expenses set currency = 'USD', original_currency = 'USD' where id = ${expenseId}`,
  "adding a payment": (tx, ledger) => insertPayment(tx, ledger, "USD"),
  "changing a payment": async (tx, ledger) => {
    await insertPayment(tx, ledger, "EUR");
    await tx`update payments set currency = 'USD' where group_id = ${ledger.groupId}`;
  },
  "changing the group": (tx, { groupId }) =>
    tx`update groups set currency = 'USD' where id = ${groupId}`,
};

for (const [what, write] of Object.entries(wrongCurrency)) {
  test(`${what} so that its currency is not the group's is refused`, async () => {
    const ledger = await newLedger();
    await expect(sql.begin((tx) => write(tx, ledger))).rejects.toMatchObject(WRONG_CURRENCY);
  });
}

const wrongSum: Record<string, (tx: Query, ledger: Ledger) => Promise<unknown>> = {
  "an expense without shares": (tx, { groupId, ann }) => insertExpense(tx, groupId, ann),
  "an added share": (tx, { expenseId, cem }) => insertShare(tx, expenseId, cem, 1),
  "a changed share": (tx, { expenseId, ben }) =>
    tx`update expense_shares set amount_minor = 399 where expense_id = ${expenseId} and user_id = ${ben}`,
  "a deleted share": (tx, { expenseId, ben }) =>
    tx`delete from expense_shares where expense_id = ${expenseId} and user_id = ${ben}`,
  "all shares deleted": (tx, { expenseId }) =>
    tx`delete from expense_shares where expense_id = ${expenseId}`,
  "a changed amount": (tx, { expenseId }) =>
    tx`update expenses set amount_minor = 1001, original_amount_minor = 1001 where id = ${expenseId}`,
  "a changed id after the shares are gone": async (tx, { expenseId }) => {
    await tx`delete from expense_shares where expense_id = ${expenseId}`;
    await tx`update expenses set id = ${randomUUID()} where id = ${expenseId}`;
  },
  // The expense the share goes to stays right, the one it leaves does not.
  "a share moved away": async (tx, { groupId, expenseId, ann, ben }) => {
    const other = await insertExpense(tx, groupId, ann);
    await insertShare(tx, other, ann, 600);
    await tx`update expense_shares set expense_id = ${other}
      where expense_id = ${expenseId} and user_id = ${ben}`;
  },
  // The other way round. The receiving expense is committed before, so only the move can queue its check.
  "a share moved in": async (tx, { groupId, expenseId, ann, ben, cem }) => {
    const other = await sql.begin(async (earlier) => {
      const id = await insertExpense(earlier, groupId, ann);
      await insertShare(earlier, id, ann, 1000);
      await insertShare(earlier, id, cem, 0);
      return id;
    });
    await tx`update expense_shares set amount_minor = 1000 where expense_id = ${expenseId} and user_id = ${ann}`;
    await tx`update expense_shares set expense_id = ${other}
      where expense_id = ${expenseId} and user_id = ${ben}`;
  },
};

for (const [what, write] of Object.entries(wrongSum)) {
  test(`${what} that breaks the sum of an expense is refused at commit`, async () => {
    const ledger = await newLedger();
    let written = false;
    await expect(
      sql.begin(async (tx) => {
        await write(tx, ledger);
        written = true;
      }),
    ).rejects.toMatchObject(WRONG_SUM);
    expect(written).toBe(true);
    expect(await stored(ledger.expenseId)).toEqual({ amount: 1000, shares: [600, 400] });
  });
}

test("a new amount with a new split is accepted, whatever the order of the writes", async () => {
  const { expenseId, ann, cem } = await newLedger();
  await sql.begin(async (tx) => {
    await tx`delete from expense_shares where expense_id = ${expenseId}`;
    await insertShare(tx, expenseId, ann, 1500);
    await tx`update expenses set amount_minor = 2000, original_amount_minor = 2000 where id = ${expenseId}`;
    await insertShare(tx, expenseId, cem, 500);
  });
  expect(await stored(expenseId)).toEqual({ amount: 2000, shares: [1500, 500] });
});

test("deleting an expense or a whole group takes the shares and payments along", async () => {
  const first = await newLedger();
  await sql`delete from expenses where id = ${first.expenseId}`;
  expect(await stored(first.expenseId)).toEqual({ amount: undefined, shares: [] });

  const second = await newLedger();
  await insertPayment(sql, second, "EUR");
  await sql`delete from groups where id = ${second.groupId}`;
  expect(await stored(second.expenseId)).toEqual({ amount: undefined, shares: [] });
  expect(await sql`select 1 from payments where group_id = ${second.groupId}`).toHaveLength(0);
});

test("of two transactions that change one expense, the one that no longer adds up is refused", async () => {
  const { expenseId, ann, ben } = await newLedger();
  const first = await holdLock(async (query) => {
    await query`update expenses set amount_minor = 1100, original_amount_minor = 1100 where id = ${expenseId}`;
    await query`update expense_shares set amount_minor = 700
      where expense_id = ${expenseId} and user_id = ${ann}`;
  });
  // Right for the amount of 10.00 this transaction starts from, wrong once the first one is saved.
  const second = sql
    .begin(async (tx) => {
      await tx`update expense_shares set amount_minor = 500
        where expense_id = ${expenseId} and user_id = ${ben}`;
      await tx`update expense_shares set amount_minor = 500
        where expense_id = ${expenseId} and user_id = ${ann}`;
    })
    .then(
      () => null,
      (error: unknown) => error,
    );
  try {
    await expect.poll(first.waiting).toBe(1);
  } finally {
    await first.release();
  }
  expect(await second).toMatchObject(WRONG_SUM);
  expect(await stored(expenseId)).toEqual({ amount: 1100, shares: [700, 400] });
});

test("two members editing the split of one expense at the same time both succeed", async ({
  page,
  browser,
  extraHTTPHeaders,
}) => {
  const email = uniqueEmail();
  await signIn(page, email);
  const name = `Flat ${randomUUID().slice(0, 8)}`;
  const id = await createGroup(page, name, "EUR");
  const member = await joinedMember(browser, extraHTTPHeaders, await inviteLink(page), name);
  await page.reload();
  await addExpense(page, { description: "Dinner", amount: "30.00" });
  await member.page.reload();
  const [expense] = await sql<{ id: string }[]>`select id from expenses where group_id = ${id}`;

  for (const [editor, amount, own, other] of [
    [page, "40.00", "25.00", "15.00"],
    [member.page, "50.00", "20.00", "30.00"],
  ] as const) {
    await editor.getByRole("link", { name: "Edit Dinner" }).click();
    await editor.getByLabel("Amount (EUR)", { exact: true }).fill(amount);
    await editor.getByRole("radio", { name: "By exact amounts" }).check();
    await editor.getByLabel(`Amount (EUR) for ${email}`).fill(own);
    await editor.getByLabel(`Amount (EUR) for ${member.email}`).fill(other);
  }

  const lock = await holdLock(
    (query) => query`select 1 from expenses where id = ${expense!.id} for update`,
  );
  try {
    await page.getByRole("button", { name: "Save changes" }).click({ noWaitAfter: true });
    await expect.poll(lock.waiting).toBe(1);
    await member.page.getByRole("button", { name: "Save changes" }).click({ noWaitAfter: true });
    await expect.poll(lock.waiting).toBe(2);
  } finally {
    await lock.release();
  }

  await expect(page).toHaveURL(`/groups/${id}`);
  await expect(member.page).toHaveURL(`/groups/${id}`);
  expect(await stored(expense!.id)).toEqual({ amount: 5000, shares: [3000, 2000] });
  await member.context.close();
});
