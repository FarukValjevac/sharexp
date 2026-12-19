// The group's activity feed: expense and payment entries in one list. Pure.

type Stamped = { id: string; createdAt: Date };

export type FeedItem<E, P> = { type: "expense"; entry: E } | { type: "payment"; entry: P };

/**
 * Merges expense and payment activity into one feed, newest first (ties by id, descending, so the
 * order never depends on the input order), and keeps the latest `limit` entries.
 */
export function mergeFeed<E extends Stamped, P extends Stamped>(
  expenses: readonly E[],
  payments: readonly P[],
  limit: number,
): FeedItem<E, P>[] {
  const items: FeedItem<E, P>[] = [
    ...expenses.map((entry) => ({ type: "expense" as const, entry })),
    ...payments.map((entry) => ({ type: "payment" as const, entry })),
  ];
  return items
    .sort(
      (a, b) =>
        b.entry.createdAt.getTime() - a.entry.createdAt.getTime() ||
        (a.entry.id < b.entry.id ? 1 : a.entry.id > b.entry.id ? -1 : 0),
    )
    .slice(0, limit);
}
