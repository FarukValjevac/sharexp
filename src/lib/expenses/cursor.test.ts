import { describe, expect, it } from "vitest";
import { expensePageOf, formatExpenseCursor, parseExpenseCursor } from "./cursor";

const ID = "00000000-0000-4000-8000-00000000000a";
const cursor = { spentOn: "2026-12-05", at: "1797638400123456", id: ID };

describe("parseExpenseCursor", () => {
  it("reads back what formatExpenseCursor wrote, to the microsecond", () => {
    expect(formatExpenseCursor(cursor)).toBe(`2026-12-05_1797638400123456_${ID}`);
    expect(parseExpenseCursor(formatExpenseCursor(cursor))).toEqual(cursor);
  });

  it.each([
    undefined,
    [formatExpenseCursor(cursor), formatExpenseCursor(cursor)],
    "",
    "2026-12-05",
    `12_${ID}`,
    `_12_${ID}`,
    `2026-02-30_12_${ID}`,
    `1999-12-31_12_${ID}`,
    `2026-12-05_-1_${ID}`,
    `2026-12-05_12_not-a-uuid`,
    `2026-12-05_12_${ID}_${ID}`,
  ])("reads %j as no cursor", (value) => {
    expect(parseExpenseCursor(value)).toBeNull();
  });
});

describe("expensePageOf", () => {
  const rows = ["3", "2", "1"].map((at) => ({ ...cursor, at, description: `Expense ${at}` }));

  it("points at the last entry shown when there are more", () => {
    expect(expensePageOf(rows, 2)).toEqual({
      items: rows.slice(0, 2),
      older: { ...cursor, at: "2" },
    });
  });

  it("has no older page when the rows fit exactly, or when there are none", () => {
    expect(expensePageOf(rows, 3)).toEqual({ items: rows, older: null });
    expect(expensePageOf([], 3)).toEqual({ items: [], older: null });
  });
});
