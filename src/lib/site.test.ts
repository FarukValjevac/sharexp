import { describe, expect, it } from "vitest";
import { APP_NAME, pageTitle } from "./site";

describe("pageTitle", () => {
  it("returns the app name when no page is given", () => {
    expect(pageTitle()).toBe(APP_NAME);
  });

  it("puts the page name before the app name", () => {
    expect(pageTitle("Groups")).toBe("Groups · sharexp");
  });

  it("ignores a page name that is only whitespace", () => {
    expect(pageTitle("   ")).toBe(APP_NAME);
  });

  it("trims the page name", () => {
    expect(pageTitle("  Settings ")).toBe("Settings · sharexp");
  });
});
