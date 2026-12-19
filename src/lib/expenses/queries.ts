import "server-only";

import { and, asc, desc, eq, exists, gte, ilike, lte, sql } from "drizzle-orm";
import { union } from "drizzle-orm/pg-core";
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
import type { UserEmail } from "@/lib/users/display";
import type { ConvertedExpense, ExpenseOriginal } from "./conversion";
import { containsPattern, type ExpenseFilters } from "./filters";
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
  payerEmail: UserEmail;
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

/**
 * The group's expenses, newest first (by date, then by when they were recorded), with the payer's
 * email; only those matching every given filter (checked by `parseExpenseFilters`).
 */
export async function listExpenses(
  { group }: GroupAccess,
  filters: ExpenseFilters = {},
): Promise<ExpenseListItem[]> {
  const conditions = [eq(expenses.groupId, group.id)];
  if (filters.q) conditions.push(ilike(expenses.description, containsPattern(filters.q)));
  if (filters.payer) conditions.push(eq(expenses.paidBy, filters.payer));
  if (filters.participant) {
    conditions.push(
      exists(
        db
          .select({ one: sql`1` })
          .from(expenseShares)
          .where(
            and(
              eq(expenseShares.expenseId, expenses.id),
              eq(expenseShares.userId, filters.participant),
            ),
          ),
      ),
    );
  }
  if (filters.from) conditions.push(gte(expenses.spentOn, filters.from));
  if (filters.to) conditions.push(lte(expenses.spentOn, filters.to));
  if (filters.currency) conditions.push(eq(expenses.originalCurrency, filters.currency));
  return db
    .select(listColumns)
    .from(expenses)
    .innerJoin(users, eq(users.id, expenses.paidBy))
    .where(and(...conditions))
    .orderBy(desc(expenses.spentOn), desc(expenses.createdAt), desc(expenses.id));
}

/** Everyone who paid or shares an expense of the group, each once, with their email. */
export async function listExpensePeople({
  group,
}: GroupAccess): Promise<{ userId: string; email: UserEmail }[]> {
  const payers = db
    .select({ userId: users.id, email: users.email })
    .from(expenses)
    .innerJoin(users, eq(users.id, expenses.paidBy))
    .where(eq(expenses.groupId, group.id));
  const sharers = db
    .select({ userId: users.id, email: users.email })
    .from(expenseShares)
    .innerJoin(expenses, eq(expenses.id, expenseShares.expenseId))
    .innerJoin(users, eq(users.id, expenseShares.userId))
    .where(eq(expenses.groupId, group.id));
  // `union` drops duplicates.
  return union(payers, sharers);
}

/** The currencies the group's expenses were entered in, each once, sorted. */
export async function listExpenseCurrencies({ group }: GroupAccess): Promise<string[]> {
  const rows = await db
    .selectDistinct({ currency: expenses.originalCurrency })
    .from(expenses)
    .where(eq(expenses.groupId, group.id))
    .orderBy(asc(expenses.originalCurrency));
  return rows.map((row) => row.currency);
}

export type ExpenseShareDetail = {
  userId: string;
  email: UserEmail;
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

/**
 * The participants' emails of every expense of the group, by expense id, each list in the same
 * order as `getExpense` gives the shares (current members in join order, then others by user id).
 */
export async function listParticipantEmails({
  group,
}: GroupAccess): Promise<Map<string, UserEmail[]>> {
  const rows = await db
    .select({ expenseId: expenseShares.expenseId, email: users.email })
    .from(expenseShares)
    .innerJoin(expenses, eq(expenses.id, expenseShares.expenseId))
    .innerJoin(users, eq(users.id, expenseShares.userId))
    .leftJoin(
      groupMembers,
      and(eq(groupMembers.groupId, group.id), eq(groupMembers.userId, expenseShares.userId)),
    )
    .where(eq(expenses.groupId, group.id))
    .orderBy(
      asc(expenseShares.expenseId),
      sql`${groupMembers.joinedAt} asc nulls last`,
      asc(expenseShares.userId),
    );
  const byExpense = new Map<string, UserEmail[]>();
  for (const { expenseId, email } of rows) {
    const list = byExpense.get(expenseId);
    if (list) list.push(email);
    else byExpense.set(expenseId, [email]);
  }
  return byExpense;
}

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

/**
 * Every expense of the group with who paid and each participant's part: the input for balances.
 * Runs on `executor` (default: the pool).
 */
export async function listGroupShares(
  { group }: { group: { id: string } },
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
