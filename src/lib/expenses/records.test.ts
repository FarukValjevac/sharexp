import { describe, expect, it } from "vitest";
import { MAX_AMOUNT_MINOR } from "@/lib/money";
import type { ConvertedExpense, ExpenseOriginal } from "./conversion";
import {
  assertStorableConversion,
  assertStorableExpense,
  editFormPeople,
  type ExpenseWrite,
  groupShareRows,
  isExpenseId,
  peopleOnExpense,
} from "./records";

const A = "00000000-0000-4000-8000-00000000000a";
const B = "00000000-0000-4000-8000-00000000000b";
const C = "00000000-0000-4000-8000-00000000000c";

const expense = (overrides: Partial<ExpenseWrite> = {}): ExpenseWrite => ({
  description: "Dinner",
  amountMinor: 10000,
  spentOn: "2026-12-19",
  paidBy: A,
  splitMode: "even",
  shares: [
    { userId: A, amountMinor: 3334, inputValue: null },
    { userId: B, amountMinor: 3333, inputValue: null },
    { userId: C, amountMinor: 3333, inputValue: null },
  ],
  ...overrides,
});

describe("isExpenseId", () => {
  it("accepts a uuid and rejects anything else", () => {
    expect(isExpenseId(A)).toBe(true);
    expect(isExpenseId("not-a-uuid")).toBe(false);
    expect(isExpenseId(`${A}x`)).toBe(false);
    expect(isExpenseId(42)).toBe(false);
    expect(isExpenseId(undefined)).toBe(false);
  });
});

describe("assertStorableExpense", () => {
  it("accepts shares that add up to the amount", () => {
    expect(() => assertStorableExpense(expense())).not.toThrow();
  });

  it("accepts a zero share and stored input values", () => {
    const input = expense({
      amountMinor: 1,
      splitMode: "exact",
      shares: [
        { userId: A, amountMinor: 1, inputValue: 1 },
        { userId: B, amountMinor: 0, inputValue: 0 },
      ],
    });
    expect(() => assertStorableExpense(input)).not.toThrow();
  });

  it.each([
    ["shares one cent short", { shares: [{ userId: A, amountMinor: 9999, inputValue: null }] }],
    ["no shares", { shares: [] }],
    [
      "a participant twice",
      {
        shares: [
          { userId: A, amountMinor: 5000, inputValue: null },
          { userId: A, amountMinor: 5000, inputValue: null },
        ],
      },
    ],
    [
      "a negative share",
      {
        shares: [
          { userId: A, amountMinor: 10001, inputValue: null },
          { userId: B, amountMinor: -1, inputValue: null },
        ],
      },
    ],
    [
      "a fractional share",
      {
        shares: [
          { userId: A, amountMinor: 5000.5, inputValue: null },
          { userId: B, amountMinor: 4999.5, inputValue: null },
        ],
      },
    ],
    ["a negative input value", { shares: [{ userId: A, amountMinor: 10000, inputValue: -1 }] }],
    ["amount zero", { amountMinor: 0, shares: [{ userId: A, amountMinor: 0, inputValue: null }] }],
    [
      "amount above the maximum",
      {
        amountMinor: MAX_AMOUNT_MINOR + 1,
        shares: [{ userId: A, amountMinor: MAX_AMOUNT_MINOR + 1, inputValue: null }],
      },
    ],
  ] satisfies [string, Partial<ExpenseWrite>][])("refuses %s with a fixed message", (_, bad) => {
    expect(() => assertStorableExpense(expense(bad))).toThrow("Expense is not storable");
  });
});

describe("assertStorableConversion", () => {
  const original: ExpenseOriginal = {
    amountMinor: 10000,
    currency: "USD",
    rateDate: "2026-12-18",
    fromPerEur: "1.0815",
    toPerEur: "1",
  };
  const converted = (
    overrides: Partial<ConvertedExpense> = {},
    originalOverrides: Partial<ExpenseOriginal> = {},
  ): ConvertedExpense => ({
    ...expense({ amountMinor: 9246 }),
    shares: [{ userId: A, amountMinor: 9246, inputValue: null }],
    currency: "EUR",
    ...overrides,
    original: { ...original, ...originalOverrides },
  });

  it("accepts a converted expense whose rate day is before the expense date", () => {
    expect(() => assertStorableConversion(converted(), "EUR")).not.toThrow();
  });

  it("accepts a home-currency expense stored unconverted", () => {
    const home = converted(
      { amountMinor: 10000 },
      { currency: "EUR", amountMinor: 10000, fromPerEur: "1", rateDate: "2026-12-19" },
    );
    expect(() => assertStorableConversion(home, "EUR")).not.toThrow();
  });

  it.each([
    ["a total in another currency than the home one", { currency: "USD" }, {}],
    ["an original amount of 0", {}, { amountMinor: 0 }],
    ["an original amount above the limit", {}, { amountMinor: MAX_AMOUNT_MINOR + 1 }],
    ["a malformed original currency", {}, { currency: "usd" }],
    ["a rate that is not a positive decimal", {}, { fromPerEur: "0" }],
    ["a rate written as a float", {}, { toPerEur: "1e3" }],
    ["a malformed rate date", {}, { rateDate: "2026-12-32" }],
    ["a rate date after the expense date", {}, { rateDate: "2026-12-20" }],
    ["a home-currency expense with a rate", {}, { currency: "EUR", fromPerEur: "1.0815" }],
    ["a home-currency expense with another amount", {}, { currency: "EUR", fromPerEur: "1" }],
  ] satisfies [string, Partial<ConvertedExpense>, Partial<ExpenseOriginal>][])(
    "refuses %s with a fixed message",
    (_, overrides, originalOverrides) => {
      expect(() =>
        assertStorableConversion(converted(overrides, originalOverrides), "EUR"),
      ).toThrow("Expense conversion is not storable");
    },
  );
});

describe("groupShareRows", () => {
  it("groups rows per expense in first-seen order", () => {
    const grouped = groupShareRows([
      { expenseId: "e2", paidBy: B, expenseAmountMinor: 300, userId: A, amountMinor: 100 },
      { expenseId: "e1", paidBy: A, expenseAmountMinor: 50, userId: A, amountMinor: 50 },
      { expenseId: "e2", paidBy: B, expenseAmountMinor: 300, userId: B, amountMinor: 200 },
    ]);
    expect(grouped).toEqual([
      {
        id: "e2",
        paidBy: B,
        amountMinor: 300,
        shares: [
          { userId: A, amountMinor: 100 },
          { userId: B, amountMinor: 200 },
        ],
      },
      { id: "e1", paidBy: A, amountMinor: 50, shares: [{ userId: A, amountMinor: 50 }] },
    ]);
  });

  it("returns nothing for no rows", () => {
    expect(groupShareRows([])).toEqual([]);
  });
});

describe("peopleOnExpense and editFormPeople", () => {
  const person = (userId: string) => ({ userId, email: `${userId.slice(-1)}@example.test` });
  const D = "00000000-0000-4000-8000-00000000000d";

  it("lists participants in order, then a payer who does not share, each once", () => {
    const expense = { paidBy: C, payerEmail: "c@example.test", shares: [person(B), person(A)] };
    expect(peopleOnExpense(expense)).toEqual([person(B), person(A), person(C)]);
    expect(peopleOnExpense({ ...expense, paidBy: A, payerEmail: "a@example.test" })).toEqual([
      person(B),
      person(A),
    ]);
  });

  it("offers current members in join order, then former members on the expense by id", () => {
    const members = [person(B), person(A)];
    const expense = { paidBy: D, payerEmail: "d@example.test", shares: [person(D), person(C)] };
    expect(editFormPeople(members, expense)).toEqual([person(B), person(A), person(C), person(D)]);
    expect(editFormPeople(members, { ...expense, paidBy: A, shares: [person(A)] })).toEqual(
      members,
    );
  });
});
