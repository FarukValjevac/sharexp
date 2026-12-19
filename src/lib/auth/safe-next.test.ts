import { describe, expect, it } from "vitest";
import { safeNextPath, signInPath } from "./safe-next";

describe("safeNextPath", () => {
  it("accepts same-site relative paths with query and hash", () => {
    expect(safeNextPath("/")).toBe("/");
    expect(safeNextPath("/groups/123")).toBe("/groups/123");
    expect(safeNextPath("/invite/abc?x=1#top")).toBe("/invite/abc?x=1#top");
  });

  it.each([
    ["protocol-relative URL", "//evil.com"],
    ["protocol-relative URL with path", "//evil.com/groups"],
    ["absolute https URL", "https://evil.com"],
    ["absolute http URL", "http://localhost:3000/groups"],
    ["javascript URL", "javascript:alert(1)"],
    ["backslash host", "/\\evil.com"],
    ["backslash later in the path", "/groups\\..\\evil"],
    ["tab that browsers strip", "/\t/evil.com"],
    ["newline", "/groups\n/x"],
    ["relative path without leading slash", "groups/1"],
    ["empty string", ""],
    ["dot segment before an empty segment", "/.//evil.com"],
    ["parent segment before an empty segment", "/groups/..//evil.com"],
    ["parent segments past the root before an empty segment", "/a/../..//evil.com/x"],
    ["encoded dot segment before an empty segment", "/%2e//evil.com"],
  ])("rejects a %s", (_name, value) => {
    expect(safeNextPath(value)).toBeNull();
  });

  it("rejects values that are not strings or are too long", () => {
    expect(safeNextPath(undefined)).toBeNull();
    expect(safeNextPath(null)).toBeNull();
    expect(safeNextPath(["/groups"])).toBeNull();
    expect(safeNextPath(`/${"a".repeat(2048)}`)).toBeNull();
  });

  it("normalises dot segments so the result stays on the site", () => {
    expect(safeNextPath("/groups/../invite/x")).toBe("/invite/x");
  });

  it.each([
    "/",
    "/groups/123",
    "/invite/abc?x=1#top",
    "/groups/../invite/x",
    "/a/./b//c",
    "/.//evil.com",
    "/groups/..//evil.com",
  ])("is idempotent for %s", (value) => {
    const once = safeNextPath(value);
    expect(safeNextPath(once)).toBe(once);
  });
});

describe("signInPath", () => {
  it("adds a safe next path as an encoded query parameter", () => {
    expect(signInPath("/invite/abc?x=1")).toBe("/sign-in?next=%2Finvite%2Fabc%3Fx%3D1");
  });

  it("drops an unsafe, missing or root next path", () => {
    expect(signInPath("//evil.com")).toBe("/sign-in");
    expect(signInPath(undefined)).toBe("/sign-in");
    expect(signInPath("/")).toBe("/sign-in");
  });
});
