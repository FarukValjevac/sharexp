// The group's activity feed: expense, payment and membership entries in one list, newest first,
// paged by a keyset cursor. Pure.

import { z } from "zod";

/** Entries per page of the feed. */
export const FEED_PAGE_SIZE = 20;

/**
 * A point in the feed: an entry's time in microseconds since the Unix epoch (Postgres keeps
 * microseconds, a `Date` only milliseconds, so the cursor carries them as a decimal string) and its
 * id. A page "before" a cursor holds the entries that sort after it: older, or as old with a
 * smaller id.
 */
export type FeedCursor = { at: string; id: string };

/** What every feed entry carries for ordering. */
export type Ordered = FeedCursor & { createdAt: Date };

export type FeedItem<E, P, M> =
  { type: "expense"; entry: E } | { type: "payment"; entry: P } | { type: "membership"; entry: M };

export type FeedPage<E, P, M> = {
  items: FeedItem<E, P, M>[];
  /** The cursor for the next (older) page, or null on the last page. */
  older: FeedCursor | null;
};

const idSchema = z.uuid();
// Microseconds since the epoch, at most 16 digits (well past the year 2200), no leading zeros.
const atPattern = /^(0|[1-9]\d{0,15})$/;

/** Writes a cursor for the URL (`?before=`). */
export function formatCursor({ at, id }: FeedCursor): string {
  return `${at}_${id}`;
}

/**
 * Reads `?before=` from the URL. Anything malformed, or more than one value, reads as no cursor,
 * which shows the newest page.
 */
export function parseCursor(value: unknown): FeedCursor | null {
  if (typeof value !== "string") return null;
  const [at, id, ...rest] = value.split("_");
  if (rest.length > 0 || at === undefined || id === undefined) return null;
  if (!atPattern.test(at) || !idSchema.safeParse(id).success) return null;
  return { at, id: id.toLowerCase() };
}

/** Feed order: newer first; at the same microsecond the larger id first. */
export function compareFeed(a: FeedCursor, b: FeedCursor): number {
  const at = BigInt(b.at) - BigInt(a.at);
  if (at !== 0n) return at > 0n ? 1 : -1;
  return a.id < b.id ? 1 : a.id > b.id ? -1 : 0;
}

/**
 * Merges the three sources into one page of `limit` entries in feed order. Each source must hold
 * its entries before the cursor, newest first, and at least `limit + 1` of them when it has that
 * many, so the extra entry tells whether an older page exists.
 */
export function feedPage<E extends Ordered, P extends Ordered, M extends Ordered>(
  sources: { expenses: readonly E[]; payments: readonly P[]; membership: readonly M[] },
  limit: number = FEED_PAGE_SIZE,
): FeedPage<E, P, M> {
  const all: FeedItem<E, P, M>[] = [
    ...sources.expenses.map((entry) => ({ type: "expense" as const, entry })),
    ...sources.payments.map((entry) => ({ type: "payment" as const, entry })),
    ...sources.membership.map((entry) => ({ type: "membership" as const, entry })),
  ].sort((a, b) => compareFeed(a.entry, b.entry));
  const items = all.slice(0, limit);
  const last = items.at(-1);
  return {
    items,
    older: all.length > limit && last ? { at: last.entry.at, id: last.entry.id } : null,
  };
}
