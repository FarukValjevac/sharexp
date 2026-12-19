// Pure: the "Settle up" suggestions of a group, built from its balance lines.
import { z } from "zod";
import type { BalanceLine } from "@/lib/expenses/balance-lines";
import { MAX_AMOUNT_MINOR } from "@/lib/money";
import type { UserEmail } from "@/lib/users/display";
import { suggestTransfers } from "./transfers";

/** Someone named in a suggestion; `isMember: false` marks a former member. */
export type SuggestionPerson = { userId: string; email: UserEmail; isMember: boolean };

/** One suggested transfer with both people, in the engine's order. */
export type Suggestion = { from: SuggestionPerson; to: SuggestionPerson; amountMinor: number };

/**
 * The fewest transfers that settle the group (`suggestTransfers`), with each person's email and
 * whether they are still a member. `lines` are the group's balance lines (`balanceLines`): every
 * current member plus every former member with a balance other than zero, so they add up to 0.
 * Empty when everyone is settled.
 */
export function settleSuggestions(lines: readonly BalanceLine[]): Suggestion[] {
  const people = new Map(
    lines.map(({ userId, email, isMember }) => [userId, { userId, email, isMember }]),
  );
  const balances = new Map(lines.map((line) => [line.userId, line.balanceMinor]));
  return suggestTransfers(balances).map(({ from, to, amountMinor }) => ({
    from: people.get(from)!,
    to: people.get(to)!,
    amountMinor,
  }));
}

/** A transfer a member asks to mark as paid: who pays whom how much, in minor units. */
export type TransferChoice = { fromUserId: string; toUserId: string; amountMinor: number };

const choiceSchema = z.object({
  from: z.uuid(),
  to: z.uuid(),
  amount: z.string().regex(/^[1-9][0-9]{0,14}$/),
});

/**
 * Reads `from`, `to` and `amount` (minor units) from form fields or query parameters; null when
 * any is missing or malformed. Ids are lower-cased like the stored ones.
 */
export function parseTransferChoice(input: {
  from: unknown;
  to: unknown;
  amount: unknown;
}): TransferChoice | null {
  const parsed = choiceSchema.safeParse(input);
  if (!parsed.success) return null;
  const amountMinor = Number(parsed.data.amount);
  if (!Number.isSafeInteger(amountMinor)) return null;
  return {
    fromUserId: parsed.data.from.toLowerCase(),
    toUserId: parsed.data.to.toLowerCase(),
    amountMinor,
  };
}

/**
 * The suggestion that matches `choice` exactly (same payer, receiver and amount), or null when the
 * suggestions changed since it was shown: only a transfer that is still suggested may be recorded.
 */
export function findSuggestion(
  suggestions: readonly Suggestion[],
  choice: TransferChoice | null,
): Suggestion | null {
  if (!choice) return null;
  return (
    suggestions.find(
      (s) =>
        s.from.userId === choice.fromUserId &&
        s.to.userId === choice.toUserId &&
        s.amountMinor === choice.amountMinor,
    ) ?? null
  );
}

/** The path of the confirm page for a suggestion. */
export function settlePath(groupId: string, { from, to, amountMinor }: Suggestion): string {
  const query = new URLSearchParams({
    from: from.userId,
    to: to.userId,
    amount: String(amountMinor),
  });
  return `/groups/${groupId}/settle?${query}`;
}

/**
 * Whether "Mark as paid" may record `suggestion` as one payment: only up to the largest amount a
 * payment can hold. Balances are not capped, so a larger transfer is recorded by hand in parts.
 */
export function canMarkPaid({ amountMinor }: Pick<Suggestion, "amountMinor">): boolean {
  return amountMinor <= MAX_AMOUNT_MINOR;
}

/** Query value the group page reads to say that a suggestion was out of date. */
export const STALE_NOTICE = "stale";

/** Query value the group page reads to say that a suggestion is too large to mark as paid. */
export const TOO_LARGE_NOTICE = "too-large";

export type SettleNotice = typeof STALE_NOTICE | typeof TOO_LARGE_NOTICE;

/** The notice named by the group page's `notice` query value, or null for anything else. */
export function settleNotice(value: unknown): SettleNotice | null {
  return value === STALE_NOTICE || value === TOO_LARGE_NOTICE ? value : null;
}
