import { describe, expect, it } from "vitest";
import { isCurrencyCode } from "@/lib/currencies";
import { ECB_CURRENCIES, expenseCurrencies, isEcbCurrency } from "./ecb-currencies";

describe("ECB_CURRENCIES", () => {
  it("is sorted, without repeats, and holds only ISO 4217 codes the runtime knows", () => {
    expect([...ECB_CURRENCIES].sort()).toEqual(ECB_CURRENCIES);
    expect(new Set(ECB_CURRENCIES).size).toBe(ECB_CURRENCIES.length);
    expect(ECB_CURRENCIES.every(isCurrencyCode)).toBe(true);
  });

  it("includes EUR", () => {
    expect(ECB_CURRENCIES).toContain("EUR");
  });
});

describe("expenseCurrencies", () => {
  it("is the ECB list when the home currency is published", () => {
    expect(expenseCurrencies("EUR")).toEqual(ECB_CURRENCIES);
    expect(expenseCurrencies("USD")).toEqual(ECB_CURRENCIES);
  });

  it("adds a home currency the ECB does not publish, in code order", () => {
    const list = expenseCurrencies("KWD");
    expect(list).toHaveLength(ECB_CURRENCIES.length + 1);
    expect(list.indexOf("KWD")).toBe(list.indexOf("KRW") + 1);
    expect([...list].sort()).toEqual(list);
  });
});

describe("isEcbCurrency", () => {
  it("accepts EUR and published codes, nothing else", () => {
    expect(isEcbCurrency("EUR")).toBe(true);
    expect(isEcbCurrency("USD")).toBe(true);
    expect(isEcbCurrency("KWD")).toBe(false);
    expect(isEcbCurrency("BGN")).toBe(false);
    expect(isEcbCurrency("usd")).toBe(false);
    expect(isEcbCurrency(undefined)).toBe(false);
  });
});
