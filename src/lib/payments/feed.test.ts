import { describe, expect, it } from "vitest";
import { mergeFeed } from "./feed";

const at = (id: string, iso: string) => ({ id, createdAt: new Date(iso) });

describe("mergeFeed", () => {
  it("interleaves expense and payment entries, newest first", () => {
    const expenses = [at("e2", "2026-01-03T10:00:00Z"), at("e1", "2026-01-01T10:00:00Z")];
    const payments = [at("p1", "2026-01-02T10:00:00Z")];
    expect(mergeFeed(expenses, payments, 20).map((item) => [item.type, item.entry.id])).toEqual([
      ["expense", "e2"],
      ["payment", "p1"],
      ["expense", "e1"],
    ]);
  });

  it("keeps only the latest `limit` entries", () => {
    const expenses = [at("e1", "2026-01-01T10:00:00Z")];
    const payments = [at("p2", "2026-01-03T10:00:00Z"), at("p1", "2026-01-02T10:00:00Z")];
    expect(mergeFeed(expenses, payments, 2).map((item) => item.entry.id)).toEqual(["p2", "p1"]);
  });

  it("breaks ties at the same time by id, whatever the input order", () => {
    const same = "2026-01-01T10:00:00Z";
    const a = mergeFeed([at("b", same)], [at("a", same), at("c", same)], 20);
    const b = mergeFeed([at("b", same)], [at("c", same), at("a", same)], 20);
    expect(a.map((item) => item.entry.id)).toEqual(["c", "b", "a"]);
    expect(b).toEqual(a);
  });

  it("is empty when nothing happened", () => {
    expect(mergeFeed([], [], 20)).toEqual([]);
  });
});
