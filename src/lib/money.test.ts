import { describe, expect, it } from "vitest";
import {
  formatMoney,
  MAX_AMOUNT_MINOR,
  minorDigits,
  minorToDecimal,
  parseAmount,
  parsePercent,
} from "./money";

describe("minorDigits", () => {
  it("knows the minor digits of a currency from Intl", () => {
    expect(minorDigits("EUR")).toBe(2);
    expect(minorDigits("JPY")).toBe(0);
    expect(minorDigits("KWD")).toBe(3);
  });

  it("throws only for a malformed code", () => {
    expect(minorDigits("XYZ")).toBe(2);
    expect(() => minorDigits("EU")).toThrow(RangeError);
  });
});

describe("formatMoney", () => {
  // Intl puts a no-break space between number and symbol in German.
  const plain = (text: string) => text.replace(/\s/g, " ");

  it("shows the ISO code instead of the symbol on request", () => {
    expect(plain(formatMoney(10000, "USD", "en", "code"))).toBe("USD 100.00");
    expect(plain(formatMoney(10000, "USD", "de", "code"))).toBe("100,00 USD");
    expect(plain(formatMoney(100, "JPY", "en", "code"))).toBe("JPY 100");
  });

  it.each([
    [123450, "EUR", "en", "€1,234.50"],
    [123450, "EUR", "de", "1.234,50 €"],
    [1, "EUR", "en", "€0.01"],
    [-1005, "EUR", "en", "-€10.05"],
    [1500, "JPY", "en", "¥1,500"],
    [1005, "KWD", "en", "KWD 1.005"],
    [MAX_AMOUNT_MINOR, "EUR", "en", "€10,000,000.00"],
  ])("formats %i %s in %s as %s", (amountMinor, currency, locale, expected) => {
    expect(plain(formatMoney(amountMinor, currency, locale))).toBe(expected);
  });
});

describe("minorToDecimal", () => {
  it.each([
    [3050, 2, "30.50"],
    [1, 2, "0.01"],
    [0, 2, "0.00"],
    [-1005, 2, "-10.05"],
    [1500, 0, "1500"],
    [1005, 3, "1.005"],
    [MAX_AMOUNT_MINOR, 2, "10000000.00"],
  ])("writes %i with %i digits as %s", (amountMinor, digits, expected) => {
    expect(minorToDecimal(amountMinor, digits)).toBe(expected);
  });

  it("gives back what parseAmount reads", () => {
    for (const amountMinor of [1, 99, 100, 3333, 123456, MAX_AMOUNT_MINOR]) {
      expect(parseAmount(minorToDecimal(amountMinor, 2), "EUR")).toEqual({ ok: true, amountMinor });
    }
  });
});

describe("parseAmount", () => {
  it.each([
    ["12.50", 1250],
    ["12,50", 1250],
    ["12.5", 1250],
    ["12", 1200],
    [" 7,05 ", 705],
    ["0.01", 1],
    [",99", 99],
    ["3.", 300],
    ["0012.30", 1230],
  ])("reads %j in EUR as %i cents", (input, amountMinor) => {
    expect(parseAmount(input, "EUR")).toEqual({ ok: true, amountMinor });
  });

  it("never goes through floats: 0.1 + 0.2 parsed separately add up to exactly 0.3", () => {
    const a = parseAmount("0.1", "EUR");
    const b = parseAmount("0.2", "EUR");
    expect(a.ok && b.ok && a.amountMinor + b.amountMinor).toBe(30);
    expect(parseAmount("0.29", "EUR")).toEqual({ ok: true, amountMinor: 29 });
    expect(parseAmount("1.15", "EUR")).toEqual({ ok: true, amountMinor: 115 });
    expect(parseAmount("4.35", "EUR")).toEqual({ ok: true, amountMinor: 435 });
  });

  it("follows the minor digits of the currency", () => {
    expect(parseAmount("1500", "JPY")).toEqual({ ok: true, amountMinor: 1500 });
    expect(parseAmount("1500.5", "JPY")).toEqual({ ok: false, error: "too_many_decimals" });
    expect(parseAmount("1.234", "KWD")).toEqual({ ok: true, amountMinor: 1234 });
  });

  it("refuses more decimals than the currency has", () => {
    expect(parseAmount("1.001", "EUR")).toEqual({ ok: false, error: "too_many_decimals" });
    expect(parseAmount("1.500", "EUR")).toEqual({ ok: false, error: "too_many_decimals" });
    expect(parseAmount("1,000", "EUR")).toEqual({ ok: false, error: "too_many_decimals" });
  });

  it("refuses zero and negative amounts", () => {
    expect(parseAmount("0", "EUR")).toEqual({ ok: false, error: "not_positive" });
    expect(parseAmount("0.00", "EUR")).toEqual({ ok: false, error: "not_positive" });
    expect(parseAmount("-5", "EUR")).toEqual({ ok: false, error: "not_positive" });
    expect(parseAmount("-0.01", "EUR")).toEqual({ ok: false, error: "not_positive" });
  });

  it("refuses amounts above the maximum", () => {
    expect(parseAmount("10000000.00", "EUR")).toEqual({
      ok: true,
      amountMinor: MAX_AMOUNT_MINOR,
    });
    expect(parseAmount("10000000.01", "EUR")).toEqual({ ok: false, error: "too_large" });
    expect(parseAmount("9".repeat(40), "EUR")).toEqual({ ok: false, error: "too_large" });
  });

  it.each(["", "  ", "abc", "12a", "1.2.3", "1.000,00", "1 000", "+5", "1e3", ".", "--1", "0x10"])(
    "refuses %j as invalid",
    (input) => {
      expect(parseAmount(input, "EUR")).toEqual({ ok: false, error: "invalid" });
    },
  );
});

describe("parsePercent", () => {
  it.each([
    ["33.33", 3333],
    ["33,34", 3334],
    ["50", 5000],
    ["12.5", 1250],
    ["0.01", 1],
    ["100", 10000],
    ["100.00", 10000],
  ])("reads %j as %i basis points", (input, basisPoints) => {
    expect(parsePercent(input)).toEqual({ ok: true, basisPoints });
  });

  it("refuses more than two decimals", () => {
    expect(parsePercent("33.333")).toEqual({ ok: false, error: "too_many_decimals" });
  });

  it.each(["0", "0.00", "-5", "100.01", "250"])("refuses %j as out of range", (input) => {
    expect(parsePercent(input)).toEqual({ ok: false, error: "out_of_range" });
  });

  it.each(["", "abc", "50%", "1.2.3"])("refuses %j as invalid", (input) => {
    expect(parsePercent(input)).toEqual({ ok: false, error: "invalid" });
  });
});
