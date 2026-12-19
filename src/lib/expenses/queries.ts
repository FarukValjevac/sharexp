import "server-only";

import { and, asc, desc, eq, sql } from "drizzle-orm";
import { cache } from "react";
import { db, type DbExecutor } from "@/db/client";
import {
  type ExpenseActivityKind,
  expenseActivity,
  expenseShares,
  expenses,
  groupMembers,
  users,
} from "@/db/schema";
import type { GroupAccess } from "@/lib/groups/membership";
import type { ConvertedExpense, ExpenseOriginal } from "./conversion";
import {
  assertStorableConversion,
  assertStorableExpense,
  type ExpenseWrite,
  groupShareRows,
  isExpenseId,
  type StoredBalanceExpense,
} from "./records";
import type { SplitMode } from "./split";

type Tx = Parameters<Parameters<typeof db.transaction>[0]>[0];

export type ExpenseListItem = {
  id: string;
  description: string;
  amountMinor: number;
  currency: string;
  /** Calendar date as `YYYY-MM-DD`. */
  spentOn: string;
  /**
   * The amount as entered and the rates it was converted with; for an expense entered in the home
   * currency the same amount, rates `"1"` and the expense date.
   */
  original: ExpenseOriginal;
  splitMode: SplitMode;
  paidBy: string;
  payerEmail: string;
  createdAt: Date;
};

const listColumns = {
  id: expenses.id,
  description: expenses.description,
  amountMinor: expenses.amountMinor,
  currency: expenses.currency,
  spentOn: expenses.spentOn,
  original: {
    amountMinor: expenses.originalAmountMinor,
    currency: expenses.originalCurrency,
    rateDate: expenses.rateDate,
    fromPerEur: expenses.fromPerEur,
    toPerEur: expenses.toPerEur,
  },
  splitMode: expenses.splitMode,
  paidBy: expenses.paidBy,
  payerEmail: users.email,
  createdAt: expenses.createdAt,
};

/** The group's expenses, newest first (by date, then by when they were recorded), with the payer's email. */
export async function listExpenses({ group }: GroupAccess): Promise<ExpenseListItem[]> {
  return db
    .select(listColumns)
    .from(expenses)
    .innerJoin(users, eq(users.id, expenses.paidBy))
    .where(eq(expenses.groupId, group.id))
    .orderBy(desc(expenses.spentOn), desc(expenses.createdAt), desc(expenses.id));
}

export type ExpenseShareDetail = {
  userId: string;
  email: string;
  amountMinor: number;
  inputValue: number | null;
};

export type ExpenseDetail = ExpenseListItem & { shares: ExpenseShareDetail[] };

/**
 * One expense of the group with its shares, or null for a malformed id, an unknown expense and an
 * expense of another group alike. Shares come in participant order: current members in join order,
 * then people who are no longer members, each by user id. Cached per request, like
 * `requireMembership`, so a page and its metadata share one lookup.
 */
export const getExpense = cache(async function getExpense(
  { group }: GroupAccess,
  expenseId: unknown,
): Promise<ExpenseDetail | null> {
  if (!isExpenseId(expenseId)) return null;
  const id = expenseId.toLowerCase();
  const [expense] = await db
    .select(listColumns)
    .from(expenses)
    .innerJoin(users, eq(users.id, expenses.paidBy))
    .where(and(eq(expenses.id, id), eq(expenses.groupId, group.id)))
    .limit(1);
  if (!expense) return null;
  const shares = await db
    .select({
      userId: expenseShares.userId,
      email: users.email,
      amountMinor: expenseShares.amountMinor,
      inputValue: expenseShares.inputValue,
    })
    .from(expenseShares)
    .innerJoin(users, eq(users.id, expenseShares.userId))
    .leftJoin(
      groupMembers,
      and(eq(groupMembers.groupId, group.id), eq(groupMembers.userId, expenseShares.userId)),
    )
    .where(eq(expenseShares.expenseId, id))
    .orderBy(sql`${groupMembers.joinedAt} asc nulls last`, asc(expenseShares.userId));
  return { ...expense, shares };
});

async function recordActivity(
  tx: Tx,
  access: GroupAccess,
  kind: ExpenseActivityKind,
  expenseId: string | null,
  snapshot: { description: string; amountMinor: number; currency: string },
): Promise<void> {
  await tx.insert(expenseActivity).values({
    groupId: access.group.id,
    actorId: access.user.id,
    kind,
    expenseId,
    ...snapshot,
  });
}

async function insertShares(tx: Tx, expenseId: string, input: ExpenseWrite): Promise<void> {
  await tx.insert(expenseShares).values(
    input.shares.map((share) => ({
      expenseId,
      userId: share.userId,
      amountMinor: share.amountMinor,
      inputValue: share.inputValue,
    })),
  );
}

/** The columns that record the amount as entered and its conversion. */
const originalColumns = ({ original }: ConvertedExpense) => ({
  originalAmountMinor: original.amountMinor,
  originalCurrency: original.currency,
  rateDate: original.rateDate,
  fromPerEur: original.fromPerEur,
  toPerEur: original.toPerEur,
});

/**
 * Stores a validated, already split and converted expense (total and shares in the group's
 * currency, the amount as entered and the rates used), its shares and an "added" activity entry in
 * one transaction; returns its id. Callers check payer and participants first.
 */
export async function insertExpense(access: GroupAccess, input: ConvertedExpense): Promise<string> {
  const { group, user } = access;
  assertStorableExpense(input);
  assertStorableConversion(input, group.currency);
  return db.transaction(async (tx) => {
    const [row] = await tx
      .insert(expenses)
      .values({
        groupId: group.id,
        description: input.description,
        amountMinor: input.amountMinor,
        currency: group.currency,
        spentOn: input.spentOn,
        ...originalColumns(input),
        paidBy: input.paidBy,
        splitMode: input.splitMode,
        createdBy: user.id,
      })
      .returning({ id: expenses.id });
    if (!row) throw new Error("Could not create expense");
    await insertShares(tx, row.id, input);
    await recordActivity(tx, access, "added", row.id, {
      description: input.description,
      amountMinor: input.amountMinor,
      currency: group.currency,
    });
    return row.id;
  });
}

/**
 * Replaces an expense of the group (with its amount as entered and conversion) and its shares, and
 * records an "edited" entry, in one transaction. Returns false (and changes nothing) when the id is
 * malformed or names no expense of this group.
 */
export async function updateExpense(
  access: GroupAccess,
  expenseId: unknown,
  input: ConvertedExpense,
): Promise<boolean> {
  const { group } = access;
  assertStorableExpense(input);
  assertStorableConversion(input, group.currency);
  if (!isExpenseId(expenseId)) return false;
  const id = expenseId.toLowerCase();
  return db.transaction(async (tx) => {
    const [row] = await tx
      .update(expenses)
      .set({
        description: input.description,
        amountMinor: input.amountMinor,
        spentOn: input.spentOn,
        ...originalColumns(input),
        paidBy: input.paidBy,
        splitMode: input.splitMode,
        updatedAt: sql`now()`,
      })
      .where(and(eq(expenses.id, id), eq(expenses.groupId, group.id)))
      .returning({ id: expenses.id, currency: expenses.currency });
    if (!row) return false;
    await tx.delete(expenseShares).where(eq(expenseShares.expenseId, id));
    await insertShares(tx, id, input);
    await recordActivity(tx, access, "edited", id, {
      description: input.description,
      amountMinor: input.amountMinor,
      currency: row.currency,
    });
    return true;
  });
}

/**
 * Deletes an expense of the group (its shares go with it) and records a "deleted" entry with its
 * description and amount, in one transaction. Returns false when the id is malformed or names no
 * expense of this group.
 */
export async function deleteExpense(access: GroupAccess, expenseId: unknown): Promise<boolean> {
  if (!isExpenseId(expenseId)) return false;
  const id = expenseId.toLowerCase();
  return db.transaction(async (tx) => {
    const [row] = await tx
      .delete(expenses)
      .where(and(eq(expenses.id, id), eq(expenses.groupId, access.group.id)))
      .returning({
        description: expenses.description,
        amountMinor: expenses.amountMinor,
        currency: expenses.currency,
      });
    if (!row) return false;
    // The expense is gone, so the entry keeps only the snapshot.
    await recordActivity(tx, access, "deleted", null, row);
    return true;
  });
}

export type ActivityEntry = {
  id: string;
  kind: ExpenseActivityKind;
  actorId: string;
  actorEmail: string;
  /** Null once the expense was deleted. */
  expenseId: string | null;
  description: string;
  amountMinor: number;
  currency: string;
  createdAt: Date;
};

/** The group's latest activity entries, newest first, with the actor's email. */
export async function listActivity({ group }: GroupAccess, limit = 20): Promise<ActivityEntry[]> {
  return db
    .select({
      id: expenseActivity.id,
      kind: expenseActivity.kind,
      actorId: expenseActivity.actorId,
      actorEmail: users.email,
      expenseId: expenseActivity.expenseId,
      description: expenseActivity.description,
      amountMinor: expenseActivity.amountMinor,
      currency: expenseActivity.currency,
      createdAt: expenseActivity.createdAt,
    })
    .from(expenseActivity)
    .innerJoin(users, eq(users.id, expenseActivity.actorId))
    .where(eq(expenseActivity.groupId, group.id))
    .orderBy(desc(expenseActivity.createdAt), desc(expenseActivity.id))
    .limit(limit);
}

/**
 * Every expense of the group with who paid and each participant's part: the input for balances.
 * Runs on `executor` (default: the pool).
 */
export async function listGroupShares(
  { group }: GroupAccess,
  executor: DbExecutor = db,
): Promise<StoredBalanceExpense[]> {
  const rows = await executor
    .select({
      expenseId: expenses.id,
      paidBy: expenses.paidBy,
      expenseAmountMinor: expenses.amountMinor,
      userId: expenseShares.userId,
      amountMinor: expenseShares.amountMinor,
    })
    .from(expenses)
    .innerJoin(expenseShares, eq(expenseShares.expenseId, expenses.id))
    .where(eq(expenses.groupId, group.id))
    .orderBy(asc(expenses.createdAt), asc(expenses.id), asc(expenseShares.userId));
  return groupShareRows(rows);
}
