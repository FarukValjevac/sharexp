/** One suggested payment: `from` (who owes) pays `to` (who is owed) `amountMinor` minor units. */
export type Transfer = { from: string; to: string; amountMinor: number };

/**
 * Up to this many non-zero balances the suggestions are an exact minimum (subset search, 2^n sums);
 * above it the greedy fallback runs.
 */
export const EXACT_LIMIT = 16;

type Entry = { userId: string; balance: number };

const byId = (a: string, b: string) => (a < b ? -1 : a > b ? 1 : 0);

/**
 * Who should pay whom so every balance reaches exactly 0 with as few transfers as possible.
 * Balances are in minor units (positive: the group owes them; negative: they owe the group) and
 * must be integers adding up to 0, otherwise this throws.
 *
 * With at most `EXACT_LIMIT` non-zero balances the result is minimal: the people are split into the
 * largest number of groups that each add up to 0, and a group of k people needs k - 1 transfers.
 * Above the limit, the largest debtor pays the largest creditor until all are settled. Either way
 * there are at most (non-zero balances - 1) transfers and none when everyone is settled.
 *
 * Deterministic: people are taken in user id order, ties go to the smaller user id, and the result
 * is sorted by `from`, then `to`, whatever the order of the map.
 */
export function suggestTransfers(balances: ReadonlyMap<string, number>): Transfer[] {
  let sum = 0;
  for (const [userId, balance] of balances) {
    if (!Number.isSafeInteger(balance)) throw new Error(`Balance of ${userId} is not an integer`);
    sum += balance;
  }
  if (sum !== 0) throw new Error(`Balances add up to ${sum}, not 0`);

  const entries: Entry[] = [...balances]
    .filter(([, balance]) => balance !== 0)
    .map(([userId, balance]) => ({ userId, balance }))
    .sort((a, b) => byId(a.userId, b.userId));

  const groups = entries.length <= EXACT_LIMIT ? zeroSumGroups(entries) : [entries];
  return groups.flatMap(settleGreedily).sort((a, b) => byId(a.from, b.from) || byId(a.to, b.to));
}

/**
 * Splits `entries` (adding up to 0) into the largest number of disjoint groups that each add up
 * to 0. `best[mask]` is the most zero-sum groups that the people in `mask` can be cut into when
 * taken one at a time; walking back from the full mask, every zero-sum prefix closes a group.
 */
function zeroSumGroups(entries: readonly Entry[]): Entry[][] {
  const n = entries.length;
  const size = 1 << n;
  const sums = new Float64Array(size);
  const best = new Int8Array(size);
  for (let mask = 1; mask < size; mask++) {
    const low = 31 - Math.clz32(mask & -mask);
    sums[mask] = sums[mask & (mask - 1)]! + entries[low]!.balance;
    let most = 0;
    for (let i = 0; i < n; i++) {
      if (mask & (1 << i)) most = Math.max(most, best[mask ^ (1 << i)]!);
    }
    best[mask] = most + (sums[mask] === 0 ? 1 : 0);
  }

  const groups: Entry[][] = [];
  let current: Entry[] = [];
  let mask = size - 1;
  while (mask !== 0) {
    const closes = sums[mask] === 0 ? 1 : 0;
    let i = 0;
    while (!(mask & (1 << i)) || best[mask ^ (1 << i)]! + closes !== best[mask]) i++;
    if (closes && current.length > 0) {
      groups.push(current);
      current = [];
    }
    current.push(entries[i]!);
    mask ^= 1 << i;
  }
  if (current.length > 0) groups.push(current);
  return groups;
}

/**
 * Settles one group adding up to 0: the largest debtor pays the largest creditor (ties: smaller
 * user id) the smaller of the two amounts. Each transfer settles at least one person and the last
 * one settles two, so k people need at most k - 1 transfers.
 */
function settleGreedily(group: readonly Entry[]): Transfer[] {
  const open = group.map((entry) => ({ ...entry }));
  const largest = (sign: 1 | -1) =>
    open.reduce<Entry | undefined>((top, entry) => {
      if (entry.balance * sign <= 0) return top;
      if (!top) return entry;
      const diff = Math.abs(entry.balance) - Math.abs(top.balance);
      return diff > 0 || (diff === 0 && entry.userId < top.userId) ? entry : top;
    }, undefined);

  const transfers: Transfer[] = [];
  for (;;) {
    const debtor = largest(-1);
    const creditor = largest(1);
    if (!debtor || !creditor) return transfers;
    const amountMinor = Math.min(-debtor.balance, creditor.balance);
    transfers.push({ from: debtor.userId, to: creditor.userId, amountMinor });
    debtor.balance += amountMinor;
    creditor.balance -= amountMinor;
  }
}
