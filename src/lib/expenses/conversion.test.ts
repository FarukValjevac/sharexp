import { describe, expect, it } from "vitest";
import { MAX_AMOUNT_MINOR } from "@/lib/money";
import {
  type Conversion,
  convertWithRates,
  keepsConversion,
  planConversion,
  sameCurrency,
  storedConversion,
  toHomeCurrency,
} from "./conversion";
import type { ExpenseEntry } from "./expense-form";

const [A, B, C] = ["user-a", "user-b", "user-c"];

const entry = (overrides: Partial<ExpenseEntry> = {}): ExpenseEntry => ({
  description: "Dinner",
  amountMinor: 10000,
  currency: "USD",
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

const toEur = (amountMinor: number): Conversion => ({
  amountMinor,
  currency: "EUR",
  rateDate: "2026-12-18",
  fromPerEur: "1.0814",
  toPerEur: "1",
});

function converted(input: ExpenseEntry, conversion: Conversion) {
  const result = toHomeCurrency(input, conversion);
  if (!result.ok) throw new Error(`refused: ${result.error}`);
  return result.data;
}

describe("toHomeCurrency", () => {
  it("stores the converted total, the amount as entered and the rates used", () => {
    expect(converted(entry(), toEur(9247))).toEqual({
      description: "Dinner",
      amountMinor: 9247,
      currency: "EUR",
      spentOn: "2026-12-19",
      paidBy: A,
      splitMode: "even",
      // 3082.9498, 3082.0251 and 3082.0251: the leftover cent goes to the largest remainder.
      shares: [
        { userId: A, amountMinor: 3083, inputValue: null },
        { userId: B, amountMinor: 3082, inputValue: null },
        { userId: C, amountMinor: 3082, inputValue: null },
      ],
      original: {
        amountMinor: 10000,
        currency: "USD",
        rateDate: "2026-12-18",
        fromPerEur: "1.0814",
        toPerEur: "1",
      },
    });
  });

  it("splits in proportion to exact parts and keeps the parts as entered", () => {
    const yen = entry({
      amountMinor: 1500,
      currency: "JPY",
      splitMode: "exact",
      shares: [
        { userId: A, amountMinor: 1000, inputValue: 1000 },
        { userId: B, amountMinor: 500, inputValue: 500 },
        { userId: C, amountMinor: 0, inputValue: 0 },
      ],
    });
    // 611.33, 305.67 and 0: the leftover cent goes to B; C, who shares nothing, stays at 0.
    expect(converted(yen, toEur(917)).shares).toEqual([
      { userId: A, amountMinor: 611, inputValue: 1000 },
      { userId: B, amountMinor: 306, inputValue: 500 },
      { userId: C, amountMinor: 0, inputValue: 0 },
    ]);
  });

  it("gives leftover cents on equal remainders in participant order", () => {
    const two = entry({
      amountMinor: 2,
      shares: [
        { userId: B, amountMinor: 1, inputValue: null },
        { userId: A, amountMinor: 1, inputValue: null },
      ],
    });
    expect(converted(two, toEur(3)).shares.map((s) => s.amountMinor)).toEqual([2, 1]);
  });

  it.each([1, 9247, 1_000_003, MAX_AMOUNT_MINOR])(
    "makes the home shares add up to the converted total %i",
    (total) => {
      const data = converted(entry(), toEur(total));
      expect(data.shares.reduce((sum, share) => sum + share.amountMinor, 0)).toBe(total);
      expect(data.amountMinor).toBe(total);
    },
  );

  it("refuses a converted total of 0", () => {
    expect(toHomeCurrency(entry({ amountMinor: 1 }), toEur(0))).toEqual({
      ok: false,
      error: "converted_zero",
    });
  });

  it("refuses a converted total above the largest amount", () => {
    expect(toHomeCurrency(entry(), toEur(MAX_AMOUNT_MINOR + 1))).toEqual({
      ok: false,
      error: "converted_too_large",
    });
  });

  it.each([-1, 1.5, Number.NaN])("throws a fixed error for a converted total of %d", (total) => {
    expect(() => toHomeCurrency(entry(), toEur(total))).toThrow("Conversion is not valid");
  });
});

describe("sameCurrency", () => {
  it("stores a home-currency expense as entered, with rates 1 on the expense date", () => {
    const home = entry({ currency: "EUR" });
    expect(sameCurrency(home)).toEqual({
      ...home,
      original: {
        amountMinor: 10000,
        currency: "EUR",
        rateDate: "2026-12-19",
        fromPerEur: "1",
        toPerEur: "1",
      },
    });
  });

  it("matches a conversion of the same amount", () => {
    const home = entry({ currency: "EUR" });
    const identity: Conversion = {
      amountMinor: home.amountMinor,
      currency: "EUR",
      rateDate: home.spentOn,
      fromPerEur: "1",
      toPerEur: "1",
    };
    expect(converted(home, identity)).toEqual(sameCurrency(home));
  });
});

describe("keepsConversion", () => {
  const stored = { amountMinor: 10000, currency: "USD", spentOn: "2026-12-19" };

  it("keeps the stored conversion when only description, payer or split change", () => {
    const next = entry({
      description: "Lunch",
      paidBy: B,
      splitMode: "exact",
      shares: [
        { userId: A, amountMinor: 7000, inputValue: 7000 },
        { userId: C, amountMinor: 3000, inputValue: 3000 },
      ],
    });
    expect(keepsConversion(stored, next)).toBe(true);
  });

  it.each([
    ["the amount", { amountMinor: 10001 }],
    ["the currency", { currency: "GBP" }],
    ["the date", { spentOn: "2026-12-18" }],
  ])("converts again when %s changes", (_, change) => {
    expect(keepsConversion(stored, { ...stored, ...change })).toBe(false);
  });

  it("redoes only the split on the stored converted amount", () => {
    const saved = converted(entry(), toEur(9247));
    const next = entry({
      description: "Lunch",
      splitMode: "exact",
      shares: [
        { userId: A, amountMinor: 5000, inputValue: 5000 },
        { userId: B, amountMinor: 5000, inputValue: 5000 },
      ],
    });
    expect(keepsConversion({ ...saved.original, spentOn: saved.spentOn }, next)).toBe(true);
    const again = converted(next, storedConversion(saved));
    expect(again.amountMinor).toBe(9247);
    expect(again.original).toEqual(saved.original);
    expect(again.shares.map((s) => s.amountMinor)).toEqual([4624, 4623]);
  });
});

describe("planConversion", () => {
  const saved = converted(entry(), toEur(9247));

  it("needs no rate for the home currency, on add and on edit", () => {
    expect(planConversion({ entry: entry({ currency: "EUR" }), home: "EUR" })).toEqual({
      kind: "same",
    });
    expect(
      planConversion({ entry: entry({ currency: "EUR" }), home: "EUR", stored: saved }),
    ).toEqual({ kind: "same" });
  });

  it("looks up a rate for a foreign currency on add", () => {
    expect(planConversion({ entry: entry(), home: "EUR" })).toEqual({ kind: "lookup" });
  });

  it("keeps the stored conversion on edit when amount, currency and date are unchanged", () => {
    expect(
      planConversion({ entry: entry({ description: "Lunch" }), home: "EUR", stored: saved }),
    ).toEqual({ kind: "keep", conversion: storedConversion(saved) });
  });

  it.each([
    ["the amount", { amountMinor: 10001 }],
    ["the currency", { currency: "GBP" }],
    ["the date", { spentOn: "2026-12-18" }],
  ])("looks up again on edit when %s changes", (_, change) => {
    expect(planConversion({ entry: entry(change), home: "EUR", stored: saved })).toEqual({
      kind: "lookup",
    });
  });

  it("has no rate when either currency is not published by the ECB", () => {
    expect(planConversion({ entry: entry({ currency: "KWD" }), home: "EUR" })).toEqual({
      kind: "unavailable",
    });
    expect(planConversion({ entry: entry(), home: "KWD" })).toEqual({ kind: "unavailable" });
  });
});

describe("convertWithRates", () => {
  const rates = { rateDate: "2026-12-18", fromPerEur: "1.0814", toPerEur: "1" };

  it("converts the total exactly and splits it in proportion", () => {
    const result = convertWithRates(entry(), "EUR", rates);
    expect(result.ok && result.data.amountMinor).toBe(9247);
    expect(result.ok && result.data.shares.map((s) => s.amountMinor)).toEqual([3083, 3082, 3082]);
    expect(result.ok && result.data.original).toEqual({
      amountMinor: 10000,
      currency: "USD",
      ...rates,
    });
  });

  it("refuses a total that converts to 0", () => {
    const small = entry({
      amountMinor: 1,
      currency: "JPY",
      shares: [{ userId: A, amountMinor: 1, inputValue: null }],
    });
    expect(
      convertWithRates(small, "EUR", { rateDate: "2026-12-18", fromPerEur: "250", toPerEur: "1" }),
    ).toEqual({ ok: false, error: "converted_zero" });
  });

  it("refuses a total above the limit, also beyond the safe integer range", () => {
    const big = entry({
      amountMinor: MAX_AMOUNT_MINOR,
      shares: [{ userId: A, amountMinor: MAX_AMOUNT_MINOR, inputValue: null }],
    });
    expect(convertWithRates(big, "EUR", { ...rates, fromPerEur: "0.5" })).toEqual({
      ok: false,
      error: "converted_too_large",
    });
    expect(convertWithRates(big, "EUR", { ...rates, fromPerEur: "0.0000001" })).toEqual({
      ok: false,
      error: "converted_too_large",
    });
  });
});
