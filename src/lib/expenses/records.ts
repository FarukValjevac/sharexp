// Pure shapes and checks for storing expenses; the queries in `queries.ts` use them.
import { z } from "zod";
import { MAX_AMOUNT_MINOR } from "@/lib/money";
import { isRate } from "@/lib/rates/convert";
import { isIsoDate } from "@/lib/rates/ecb-feed";
import type { UserEmail } from "@/lib/users/display";
import type { BalanceExpense } from "./balances";
import type { ConvertedExpense } from "./conversion";
import type { SplitMode } from "./split";

const expenseIdSchema = z.uuid();

/** True for a well-formed expense id. Anything else is treated as an unknown expense. */
export function isExpenseId(value: unknown): value is string {
  return expenseIdSchema.safeParse(value).success;
}

/** One participant's stored part: the computed amount and the value entered for the split mode. */
export type ExpenseShareWrite = {
  userId: string;
  amountMinor: number;
  /** Shares, basis points or exact minor units as entered; null for an even split. */
  inputValue: number | null;
};

/**
 * An expense ready to store: already validated and split, the shares in participant order.
 * The currency is always the group's, so it is not part of the input.
 */
export type ExpenseWrite = {
  description: string;
  amountMinor: number;
  /** Calendar date as `YYYY-MM-DD`. */
  spentOn: string;
  paidBy: string;
  splitMode: SplitMode;
  shares: ExpenseShareWrite[];
};

const isWholeMinor = (n: number) => Number.isSafeInteger(n) && n >= 0;

/**
 * Guards the invariants the database must never see broken: at least one participant, each once,
 * whole non-negative amounts that add up to the expense amount exactly. Callers validate and split
 * user input first, so a failure here is a programming error; the message is fixed.
 */
export function assertStorableExpense(input: ExpenseWrite): void {
  const { amountMinor, shares } = input;
  const ok =
    Number.isSafeInteger(amountMinor) &&
    amountMinor >= 1 &&
    amountMinor <= MAX_AMOUNT_MINOR &&
    shares.length > 0 &&
    new Set(shares.map((s) => s.userId)).size === shares.length &&
    shares.every(
      (s) => isWholeMinor(s.amountMinor) && (s.inputValue === null || isWholeMinor(s.inputValue)),
    ) &&
    shares.reduce((sum, s) => sum + s.amountMinor, 0) === amountMinor;
  if (!ok) throw new Error("Expense is not storable");
}

/**
 * Guards what the database stores about a conversion: the total is in the group's home currency,
 * the amount as entered is in range, both rates are positive decimals and their day is not after
 * the expense date; an expense entered in the home currency is unconverted (same amount, rates 1).
 * A failure is a programming error; the message is fixed.
 */
export function assertStorableConversion(input: ConvertedExpense, homeCurrency: string): void {
  const { original } = input;
  const unconverted =
    original.amountMinor === input.amountMinor &&
    isOne(original.fromPerEur) &&
    isOne(original.toPerEur);
  const ok =
    input.currency === homeCurrency &&
    Number.isSafeInteger(original.amountMinor) &&
    original.amountMinor >= 1 &&
    original.amountMinor <= MAX_AMOUNT_MINOR &&
    CURRENCY_CODE.test(original.currency) &&
    isRate(original.fromPerEur) &&
    isRate(original.toPerEur) &&
    isIsoDate(original.rateDate) &&
    original.rateDate <= input.spentOn &&
    (original.currency !== homeCurrency || unconverted);
  if (!ok) throw new Error("Expense conversion is not storable");
}

const CURRENCY_CODE = /^[A-Z]{3}$/;
const isOne = (rate: string) => /^0*1(\.0*)?$/.test(rate);

/** One row of an expense share joined with its expense, as `listGroupShares` reads it. */
export type ShareRow = {
  expenseId: string;
  paidBy: string;
  expenseAmountMinor: number;
  userId: string;
  amountMinor: number;
};

/** An expense reduced to what balances need (`computeBalances`), with its id. */
export type StoredBalanceExpense = BalanceExpense & {
  id: string;
  shares: { userId: string; amountMinor: number }[];
};

/** Groups share rows by expense, keeping the order in which expenses and shares first appear. */
export function groupShareRows(rows: readonly ShareRow[]): StoredBalanceExpense[] {
  const byId = new Map<string, StoredBalanceExpense>();
  for (const row of rows) {
    let expense = byId.get(row.expenseId);
    if (!expense) {
      expense = {
        id: row.expenseId,
        paidBy: row.paidBy,
        amountMinor: row.expenseAmountMinor,
        shares: [],
      };
      byId.set(row.expenseId, expense);
    }
    expense.shares.push({ userId: row.userId, amountMinor: row.amountMinor });
  }
  return [...byId.values()];
}

/** A person shown on the expense form. */
export type ExpensePerson = { userId: string; email: UserEmail };

/** An expense with its payer and participants, as `getExpense` reads it. */
export type ExpensePeople = {
  paidBy: string;
  payerEmail: UserEmail;
  shares: readonly ExpensePerson[];
};

/** Everyone already on an expense, each once: the participants in their order, then the payer. */
export function peopleOnExpense(expense: ExpensePeople): ExpensePerson[] {
  const people = new Map<string, ExpensePerson>();
  for (const { userId, email } of expense.shares) people.set(userId, { userId, email });
  if (!people.has(expense.paidBy)) {
    people.set(expense.paidBy, { userId: expense.paidBy, email: expense.payerEmail });
  }
  return [...people.values()];
}

/**
 * The people the edit form offers: current members in join order, then people on the expense who
 * are no longer members, by user id (the participant order of `inJoinOrder`).
 */
export function editFormPeople(
  members: readonly ExpensePerson[],
  expense: ExpensePeople,
): ExpensePerson[] {
  const memberIds = new Set(members.map((member) => member.userId));
  const former = peopleOnExpense(expense)
    .filter((person) => !memberIds.has(person.userId))
    .sort((a, b) => (a.userId < b.userId ? -1 : a.userId > b.userId ? 1 : 0));
  return [...members.map(({ userId, email }) => ({ userId, email })), ...former];
}
