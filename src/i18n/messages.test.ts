import { createTranslator } from "next-intl";
import { describe, expect, it } from "vitest";
import de from "../../messages/de.json";
import en from "../../messages/en.json";
import { messageKeys } from "./message-keys";

describe("messageKeys", () => {
  it("lists nested keys as dotted paths", () => {
    expect(messageKeys({ a: "x", b: { c: "y", d: { e: "z" } } })).toEqual(["a", "b.c", "b.d.e"]);
  });

  it("returns no keys for an empty object", () => {
    expect(messageKeys({})).toEqual([]);
  });
});

describe("message files", () => {
  it("German has exactly the same keys as English", () => {
    expect(messageKeys(de)).toEqual(messageKeys(en));
  });

  it("has no empty translations", () => {
    for (const messages of [en, de]) {
      const empty = messageKeys(messages).filter((key) => {
        const value = key
          .split(".")
          .reduce<unknown>((node, part) => (node as Record<string, unknown>)[part], messages);
        return typeof value !== "string" || value.trim() === "";
      });
      expect(empty).toEqual([]);
    }
  });
});

describe("English decimal errors", () => {
  const t = createTranslator({ locale: "en", messages: en });

  it.each([
    [0, "Use a whole number, without decimals."],
    [1, "Use at most 1 decimal."],
    [2, "Use at most 2 decimals."],
    [3, "Use at most 3 decimals."],
  ])("names the limit for an amount with %i decimals", (digits, expected) => {
    expect(t("ExpenseForm.error.amount.too_many_decimals", { digits })).toBe(expected);
    expect(t("PaymentForm.error.amount.too_many_decimals", { digits })).toBe(expected);
  });

  it.each([
    [0, "Enter an amount of 0 or more, without decimals."],
    [1, "Enter an amount of 0 or more, with at most 1 decimal."],
    [2, "Enter an amount of 0 or more, with at most 2 decimals."],
    [3, "Enter an amount of 0 or more, with at most 3 decimals."],
  ])("names the limit for an exact share with %i decimals", (digits, expected) => {
    expect(t("ExpenseForm.error.value.exact", { digits })).toBe(expected);
  });
});
