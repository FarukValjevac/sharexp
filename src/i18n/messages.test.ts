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
