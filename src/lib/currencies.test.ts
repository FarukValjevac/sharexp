import { describe, expect, it } from "vitest";
import {
  CURRENCY_CODES,
  currencyLabel,
  currencyOptions,
  DEFAULT_CURRENCY,
  isCurrencyCode,
} from "./currencies";

describe("currencies", () => {
  it("lists ISO 4217 codes, sorted, including the default", () => {
    expect(CURRENCY_CODES).toContain("EUR");
    expect(CURRENCY_CODES).toContain("USD");
    expect(CURRENCY_CODES).toContain(DEFAULT_CURRENCY);
    expect(CURRENCY_CODES.every((code) => /^[A-Z]{3}$/.test(code))).toBe(true);
    expect([...CURRENCY_CODES].sort()).toEqual(CURRENCY_CODES);
  });

  it("accepts only listed codes", () => {
    expect(isCurrencyCode("CHF")).toBe(true);
    expect(isCurrencyCode("chf")).toBe(false);
    expect(isCurrencyCode("XYZ")).toBe(false);
    expect(isCurrencyCode("")).toBe(false);
    expect(isCurrencyCode(null)).toBe(false);
  });

  it("labels options with the code and the name in the locale", () => {
    expect(currencyOptions("en").find((o) => o.code === "EUR")?.label).toBe("EUR – Euro");
    expect(currencyOptions("de").find((o) => o.code === "USD")?.label).toBe("USD – US-Dollar");
    expect(currencyOptions("en")).toHaveLength(CURRENCY_CODES.length);
  });

  it("labels a single code", () => {
    expect(currencyLabel("CHF", "de")).toBe("CHF – Schweizer Franken");
  });
});
