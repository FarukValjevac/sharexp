import { describe, expect, it } from "vitest";
import { parseEmail } from "./email";

describe("parseEmail", () => {
  it("trims and lowercases a valid address", () => {
    expect(parseEmail("  Ada@Example.TEST ")).toBe("ada@example.test");
  });

  it.each([
    ["an empty string", ""],
    ["a missing @", "ada.example.test"],
    ["a missing domain", "ada@"],
    ["a non-string", 42],
    ["undefined", undefined],
    ["an address longer than 254 characters", `${"a".repeat(250)}@example.test`],
  ])("rejects %s", (_name, value) => {
    expect(parseEmail(value)).toBeNull();
  });
});
