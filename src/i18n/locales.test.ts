import { describe, expect, it } from "vitest";
import { DEFAULT_LOCALE, resolveLocale } from "./locales";

describe("resolveLocale", () => {
  it("defaults to English when no cookie is set", () => {
    expect(DEFAULT_LOCALE).toBe("en");
    expect(resolveLocale(undefined)).toBe("en");
  });

  it("accepts the supported locales", () => {
    expect(resolveLocale("en")).toBe("en");
    expect(resolveLocale("de")).toBe("de");
  });

  it("falls back to English for an unsupported or malformed value", () => {
    expect(resolveLocale("fr")).toBe("en");
    expect(resolveLocale("DE")).toBe("en");
    expect(resolveLocale("")).toBe("en");
  });
});
