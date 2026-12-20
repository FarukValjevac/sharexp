import { describe, expect, it } from "vitest";
import { amountTone, formatSignedMoney } from "./amount";

describe("amountTone", () => {
  it("is positive above zero, negative below and neutral at zero", () => {
    expect(amountTone(1)).toBe("positive");
    expect(amountTone(-1)).toBe("negative");
    expect(amountTone(0)).toBe("neutral");
  });
});

describe("formatSignedMoney", () => {
  it("shows a plus or minus sign in English", () => {
    expect(formatSignedMoney(4250, "EUR", "en")).toBe("+€42.50");
    expect(formatSignedMoney(-3660, "EUR", "en")).toBe("-€36.60");
  });

  it("shows the sign in German", () => {
    expect(formatSignedMoney(4250, "EUR", "de")).toBe("+42,50\u00a0€");
    expect(formatSignedMoney(-3660, "EUR", "de")).toBe("-36,60\u00a0€");
  });

  it("shows zero without a sign", () => {
    expect(formatSignedMoney(0, "EUR", "en")).toBe("€0.00");
  });

  it("keeps the currency's minor digits and exact large amounts", () => {
    expect(formatSignedMoney(-1500, "JPY", "en")).toBe("-¥1,500");
    expect(formatSignedMoney(99_999_999_999, "USD", "en")).toBe("+$999,999,999.99");
  });
});
