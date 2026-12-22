// The keyset cursor of the expense list (newest first: date, then when recorded, then id). Pure.
import { type FeedCursor, formatCursor, parseCursor } from "@/lib/activity/feed";
import { isSpentOn } from "./expense-form";

/** Expenses per page of the expense list. */
export const EXPENSE_PAGE_SIZE = 50;

/** An expense's place in the list: its date, then the time and id as in the activity feed. */
export type ExpenseCursor = FeedCursor & { spentOn: string };

export type ExpensePage<T> = {
  items: T[];
  /** The cursor for the next (older) page, or null on the last page. */
  older: ExpenseCursor | null;
};

/** Writes a cursor for the URL (`?before=`): `<date>_<microseconds>_<id>`. */
export function formatExpenseCursor(cursor: ExpenseCursor): string {
  return `${cursor.spentOn}_${formatCursor(cursor)}`;
}

/** Reads `?before=` from the URL; anything malformed reads as no cursor, the newest page. */
export function parseExpenseCursor(value: unknown): ExpenseCursor | null {
  if (typeof value !== "string") return null;
  const [spentOn, ...rest] = value.split("_");
  const entry = parseCursor(rest.join("_"));
  return entry && isSpentOn(spentOn) ? { spentOn, ...entry } : null;
}

/** Cuts a page out of `rows`, read in list order with one row more than `limit`. */
export function expensePageOf<T extends ExpenseCursor>(
  rows: readonly T[],
  limit: number,
): ExpensePage<T> {
  const items = rows.slice(0, limit);
  const last = items.at(-1);
  return {
    items,
    older: rows.length > limit && last ? { spentOn: last.spentOn, at: last.at, id: last.id } : null,
  };
}
