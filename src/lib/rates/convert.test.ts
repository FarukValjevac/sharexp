import { describe, expect, it } from "vitest";
import { convertMinor } from "./convert";

// Real ECB rates of 2026-12-18 (see fixtures/eurofxref-hist-sample.xml).
const USD = "1.0704";
const JPY = "172.87";
const CHF = "0.9293";

describe("convertMinor", () => {
  it("keeps the amount for the same currency, whatever the rates", () => {
    expect(
      convertMinor({ amountMinor: 12345, from: "USD", to: "USD", fromPerEur: USD, toPerEur: "9" }),
    ).toBe(12345);
  });

  it("converts USD 100.00 to EUR at 1.0704 per EUR (93.4230… → 93.42)", () => {
    expect(
      convertMinor({ amountMinor: 10000, from: "USD", to: "EUR", fromPerEur: USD, toPerEur: "1" }),
    ).toBe(9342);
  });

  it("converts USD to CHF through EUR: 100.00 × 0.9293 / 1.0704 = 86.818… → 86.82", () => {
    expect(
      convertMinor({ amountMinor: 10000, from: "USD", to: "CHF", fromPerEur: USD, toPerEur: CHF }),
    ).toBe(8682);
  });

  it("converts from a currency without minor digits: JPY 10000 → EUR 57.846… → 57.85", () => {
    expect(
      convertMinor({ amountMinor: 10000, from: "JPY", to: "EUR", fromPerEur: JPY, toPerEur: "1" }),
    ).toBe(5785);
  });

  it("converts to a currency without minor digits: EUR 12.34 → JPY 2133.2158 → 2133", () => {
    expect(
      convertMinor({ amountMinor: 1234, from: "EUR", to: "JPY", fromPerEur: "1", toPerEur: JPY }),
    ).toBe(2133);
  });

  it("converts to and from a currency with three minor digits (KWD)", () => {
    // EUR 10.00 at 0.325 KWD per EUR = KWD 3.250
    expect(
      convertMinor({
        amountMinor: 1000,
        from: "EUR",
        to: "KWD",
        fromPerEur: "1",
        toPerEur: "0.325",
      }),
    ).toBe(3250);
    // KWD 1.000 at 0.325 per EUR = EUR 3.0769… → 3.08
    expect(
      convertMinor({
        amountMinor: 1000,
        from: "KWD",
        to: "EUR",
        fromPerEur: "0.325",
        toPerEur: "1",
      }),
    ).toBe(308);
    // KWD 1.000 → JPY: 172.87 / 0.325 = 531.9076… → 532
    expect(
      convertMinor({
        amountMinor: 1000,
        from: "KWD",
        to: "JPY",
        fromPerEur: "0.325",
        toPerEur: JPY,
      }),
    ).toBe(532);
  });

  it("rounds an exact half away from zero", () => {
    // EUR 1.00 × 2.5 = JPY 2.5 → 3 (not 2, as rounding half to even would give)
    expect(
      convertMinor({ amountMinor: 100, from: "EUR", to: "JPY", fromPerEur: "1", toPerEur: "2.5" }),
    ).toBe(3);
    // EUR 1.00 × 150.5 = JPY 150.5 → 151
    expect(
      convertMinor({
        amountMinor: 100,
        from: "EUR",
        to: "JPY",
        fromPerEur: "1",
        toPerEur: "150.5",
      }),
    ).toBe(151);
    // EUR 0.01 × 0.05 = KWD 0.0005 → 0.001
    expect(
      convertMinor({ amountMinor: 1, from: "EUR", to: "KWD", fromPerEur: "1", toPerEur: "0.05" }),
    ).toBe(1);
    // Negative amounts mirror positive ones: −2.5 → −3
    expect(
      convertMinor({ amountMinor: -100, from: "EUR", to: "JPY", fromPerEur: "1", toPerEur: "2.5" }),
    ).toBe(-3);
  });

  it("rounds just below a half down", () => {
    expect(
      convertMinor({
        amountMinor: 100,
        from: "EUR",
        to: "JPY",
        fromPerEur: "1",
        toPerEur: "150.49",
      }),
    ).toBe(150);
  });

  it("is exact where floating point is not (0.29 × 50 is 14.499… as a float)", () => {
    expect(Math.round(0.29 * 50)).toBe(14);
    expect(
      convertMinor({ amountMinor: 50, from: "EUR", to: "GBP", fromPerEur: "1", toPerEur: "0.29" }),
    ).toBe(15);
  });

  it("stays exact for the largest amounts and long rates", () => {
    // EUR 10,000,000.00 × 19717.36 IDR per EUR = IDR 197,173,600,000 (IDR has no minor digits)
    expect(
      convertMinor({
        amountMinor: 1_000_000_000,
        from: "EUR",
        to: "IDR",
        fromPerEur: "1",
        toPerEur: "19717.36",
      }),
    ).toBe(197_173_600_000);
    // and back: IDR 197,173,600,001 / 19717.36 = EUR 10,000,000.0000507… → 10,000,000.00
    expect(
      convertMinor({
        amountMinor: 197_173_600_001,
        from: "IDR",
        to: "EUR",
        fromPerEur: "19717.36",
        toPerEur: "1",
      }),
    ).toBe(1_000_000_000);
  });

  it("refuses malformed or non-positive rates and non-integer amounts", () => {
    const base = { amountMinor: 100, from: "EUR", to: "USD", fromPerEur: "1" };
    for (const toPerEur of ["", "0", "0.000", "-1", "1,5", "1e3", ".5", "5.", " 1", "abc"]) {
      expect(() => convertMinor({ ...base, toPerEur })).toThrow(RangeError);
    }
    expect(() => convertMinor({ ...base, toPerEur: USD, amountMinor: 1.5 })).toThrow(RangeError);
  });
});
