import { describe, expect, it } from "vitest";
import {
  compareFeed,
  type FeedCursor,
  type FeedPage,
  feedPage,
  formatCursor,
  parseCursor,
} from "./feed";

type Entry = { id: string; at: string; createdAt: Date; n: number };

const ID_A = "00000000-0000-4000-8000-00000000000a";
const ID_B = "00000000-0000-4000-8000-00000000000b";
const ID_C = "00000000-0000-4000-8000-00000000000c";

/** An entry at `at` microseconds with a numbered id. */
const entry = (n: number, at: number) => ({
  id: `00000000-0000-4000-8000-${String(n).padStart(12, "0")}`,
  at: String(at),
  createdAt: new Date(Math.floor(at / 1000)),
});

const ids = (page: { items: { type: string; entry: { id: string } }[] }) =>
  page.items.map((item) => `${item.type}:${item.entry.id.slice(-2)}`);

/** Keeps the entries of a source that sort after the cursor, like the queries do. */
const before = <T extends FeedCursor>(list: T[], cursor: FeedCursor | null) =>
  cursor ? list.filter((item) => compareFeed(item, cursor) > 0) : list;

describe("feedPage", () => {
  it("merges the three sources, newest first", () => {
    const page = feedPage({
      expenses: [entry(3, 3_000), entry(1, 1_000)],
      payments: [entry(4, 4_000)],
      membership: [entry(2, 2_000), entry(0, 0)],
    });
    expect(ids(page)).toEqual([
      "payment:04",
      "expense:03",
      "membership:02",
      "expense:01",
      "membership:00",
    ]);
    expect(page.older).toBeNull();
  });

  it("orders by the microsecond, which a Date cannot tell apart", () => {
    const page = feedPage({
      expenses: [entry(1, 5_001)],
      payments: [entry(2, 5_002)],
      membership: [entry(3, 5_000)],
    });
    expect(ids(page)).toEqual(["payment:02", "expense:01", "membership:03"]);
  });

  it("breaks ties at the same microsecond by id, descending, whatever the input order", () => {
    const a = feedPage({
      expenses: [entry(2, 7)],
      payments: [entry(1, 7)],
      membership: [entry(3, 7)],
    });
    const b = feedPage({
      expenses: [entry(2, 7)],
      payments: [entry(3, 7)],
      membership: [entry(1, 7)],
    });
    expect(ids(a)).toEqual(["membership:03", "expense:02", "payment:01"]);
    expect(ids(b).map((id) => id.slice(-2))).toEqual(["03", "02", "01"]);
  });

  it("gives a cursor at the last entry when more entries exist, and none on the last page", () => {
    const expenses = [entry(3, 30), entry(2, 20), entry(1, 10)];
    const first = feedPage({ expenses, payments: [], membership: [] }, 2);
    expect(ids(first)).toEqual(["expense:03", "expense:02"]);
    expect(first.older).toEqual({ at: "20", id: expenses[1]!.id });

    const exact = feedPage({ expenses: expenses.slice(0, 2), payments: [], membership: [] }, 2);
    expect(exact.older).toBeNull();
  });

  it("pages through every entry exactly once, ties across sources included", () => {
    // 47 entries spread over three sources, many at the same microsecond.
    const all: Entry[] = Array.from({ length: 47 }, (_, n) => ({
      ...entry(n, Math.floor(n / 4)),
      n,
    }));
    const sources = {
      expenses: all.filter(({ n }) => n % 3 === 0),
      payments: all.filter(({ n }) => n % 3 === 1),
      membership: all.filter(({ n }) => n % 3 === 2),
    };
    const newestFirst = (list: typeof all) => [...list].sort(compareFeed);
    const seen: string[] = [];
    let cursor: FeedCursor | null = null;
    let pages = 0;
    do {
      const page: FeedPage<Entry, Entry, Entry> = feedPage(
        {
          expenses: newestFirst(before(sources.expenses, cursor)).slice(0, 21),
          payments: newestFirst(before(sources.payments, cursor)).slice(0, 21),
          membership: newestFirst(before(sources.membership, cursor)).slice(0, 21),
        },
        20,
      );
      seen.push(...page.items.map((item) => item.entry.id));
      cursor = page.older && parseCursor(formatCursor(page.older));
      pages += 1;
    } while (cursor);
    expect(pages).toBe(3);
    expect(seen).toEqual(newestFirst(all).map((item) => item.id));
  });

  it("is empty when nothing happened", () => {
    expect(feedPage({ expenses: [], payments: [], membership: [] })).toEqual({
      items: [],
      older: null,
    });
  });
});

describe("parseCursor", () => {
  it("reads back what formatCursor wrote", () => {
    const cursor = { at: "1797638400123456", id: ID_A };
    expect(parseCursor(formatCursor(cursor))).toEqual(cursor);
  });

  it("reads an upper-case id as the same id", () => {
    expect(parseCursor(`12_${ID_B.toUpperCase()}`)).toEqual({ at: "12", id: ID_B });
  });

  it.each([
    undefined,
    ["12_" + ID_A, "13_" + ID_B],
    "",
    "12",
    `_${ID_A}`,
    `012_${ID_A}`,
    `-1_${ID_A}`,
    `1.5_${ID_A}`,
    `12345678901234567_${ID_A}`,
    "12_not-a-uuid",
    `12_${ID_A}_${ID_C}`,
    `12 _${ID_A}`,
  ])("reads %j as no cursor", (value) => {
    expect(parseCursor(value)).toBeNull();
  });
});

describe("compareFeed", () => {
  it("puts newer entries first, then larger ids", () => {
    expect(compareFeed({ at: "2", id: ID_A }, { at: "1", id: ID_B })).toBeLessThan(0);
    expect(compareFeed({ at: "1", id: ID_B }, { at: "1", id: ID_A })).toBeLessThan(0);
    expect(compareFeed({ at: "1", id: ID_A }, { at: "1", id: ID_A })).toBe(0);
  });

  it("compares times past the range of a double exactly", () => {
    expect(
      compareFeed({ at: "9007199254740993", id: ID_A }, { at: "9007199254740992", id: ID_B }),
    ).toBeLessThan(0);
  });
});
