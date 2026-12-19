import type { Share } from "./split";

/** An expense as far as balances care: who paid how much, and each participant's part. */
export type BalanceExpense = {
  paidBy: string;
  amountMinor: number;
  shares: readonly Share[];
};

/**
 * Each person's balance in minor units: what they paid minus what they owe. Positive means the
 * group owes them, negative means they owe the group. All balances together are always 0, because
 * every expense's shares add up to its amount. Balances are computed on read, never stored.
 */
export function computeBalances(expenses: Iterable<BalanceExpense>): Map<string, number> {
  const balances = new Map<string, number>();
  const add = (userId: string, delta: number) =>
    balances.set(userId, (balances.get(userId) ?? 0) + delta);
  for (const { paidBy, amountMinor, shares } of expenses) {
    add(paidBy, amountMinor);
    for (const share of shares) add(share.userId, -share.amountMinor);
  }
  return balances;
}
