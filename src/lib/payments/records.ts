// Pure shapes and checks for storing payments; the queries in `queries.ts` use them.
import { z } from "zod";
import type { BalanceLine } from "@/lib/expenses/balance-lines";
import type { BalanceExpense } from "@/lib/expenses/balances";
import { MAX_AMOUNT_MINOR } from "@/lib/money";
import type { UserEmail } from "@/lib/users/display";

/** Longest note on a payment, in code points (a database check matches). */
export const NOTE_MAX = 200;

const paymentIdSchema = z.uuid();

/** True for a well-formed payment id. Anything else is treated as an unknown payment. */
export function isPaymentId(value: unknown): value is string {
  return paymentIdSchema.safeParse(value).success;
}

/** A payment ready to store, already validated. The currency is always the group's. */
export type PaymentWrite = {
  fromUserId: string;
  toUserId: string;
  amountMinor: number;
  /** Calendar date as `YYYY-MM-DD`. */
  paidOn: string;
  note: string | null;
};

/**
 * Guards the invariants the database must never see broken: two different people and a whole
 * amount in range. Callers validate user input first, so a failure is a programming error.
 */
export function assertStorablePayment(input: PaymentWrite): void {
  const { amountMinor, fromUserId, toUserId, note } = input;
  const ok =
    Number.isSafeInteger(amountMinor) &&
    amountMinor >= 1 &&
    amountMinor <= MAX_AMOUNT_MINOR &&
    fromUserId !== toUserId &&
    (note === null || [...note].length <= NOTE_MAX);
  if (!ok) throw new Error("Payment is not storable");
}

/** What balances need of a payment. */
export type BalancePayment = { fromUserId: string; toUserId: string; amountMinor: number };

/**
 * A payment as `computeBalances` reads it: paid by the sender and owed entirely by the receiver, so
 * the sender's balance rises by the amount and the receiver's falls by it.
 */
export function paymentAsExpense({
  fromUserId,
  toUserId,
  amountMinor,
}: BalancePayment): BalanceExpense {
  return { paidBy: fromUserId, amountMinor, shares: [{ userId: toUserId, amountMinor }] };
}

/** A person who may send or receive a payment. */
export type PaymentParty = { userId: string; email: UserEmail; isMember: boolean };

/**
 * The sender and receiver of a stored payment, as `keep` for `paymentParties` when it is edited.
 * Marked as former members: anyone still in the group is on the balance lines, which win.
 */
export function partiesOnPayment(payment: {
  fromUserId: string;
  toUserId: string;
  fromEmail: UserEmail;
  toEmail: UserEmail;
}): PaymentParty[] {
  return [
    { userId: payment.fromUserId, email: payment.fromEmail, isMember: false },
    { userId: payment.toUserId, email: payment.toEmail, isMember: false },
  ];
}

/**
 * Who a payment form offers as sender and receiver: the balance lines (current members in join
 * order, then former members with a balance other than zero), then `keep` (the parties of an edited
 * payment who are no longer on the lines), each once.
 */
export function paymentParties(
  lines: readonly BalanceLine[],
  keep: readonly PaymentParty[] = [],
): PaymentParty[] {
  const parties = new Map<string, PaymentParty>();
  for (const { userId, email, isMember } of lines) parties.set(userId, { userId, email, isMember });
  for (const person of keep) if (!parties.has(person.userId)) parties.set(person.userId, person);
  return [...parties.values()];
}
