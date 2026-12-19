import { describe, expect, it } from "vitest";
import type { BalanceLine } from "@/lib/expenses/balance-lines";
import { MAX_AMOUNT_MINOR } from "@/lib/money";
import {
  canMarkPaid,
  findSuggestion,
  parseTransferChoice,
  settleNotice,
  settlePath,
  settleSuggestions,
  type Suggestion,
} from "./suggestions";

describe("canMarkPaid", () => {
  it("allows a transfer up to the largest amount one payment can hold", () => {
    expect(canMarkPaid({ amountMinor: 1 })).toBe(true);
    expect(canMarkPaid({ amountMinor: MAX_AMOUNT_MINOR })).toBe(true);
  });

  it("refuses a larger transfer, which balances allow", () => {
    expect(canMarkPaid({ amountMinor: MAX_AMOUNT_MINOR + 1 })).toBe(false);
    expect(canMarkPaid({ amountMinor: 1_500_001_500 })).toBe(false);
  });
});

describe("settleNotice", () => {
  it("reads the known notices", () => {
    expect(settleNotice("stale")).toBe("stale");
    expect(settleNotice("too-large")).toBe("too-large");
  });

  it("ignores anything else", () => {
    for (const value of [undefined, "", "STALE", "other", ["stale"]]) {
      expect(settleNotice(value)).toBeNull();
    }
  });
});

const A = "00000000-0000-4000-8000-00000000000a";
const B = "00000000-0000-4000-8000-00000000000b";
const C = "00000000-0000-4000-8000-00000000000c";
const D = "00000000-0000-4000-8000-00000000000d";

const line = (userId: string, balanceMinor: number, isMember = true): BalanceLine => ({
  userId,
  email: `${userId.at(-1)}@example.test`,
  balanceMinor,
  isMember,
});

describe("settleSuggestions", () => {
  it("is empty when everyone is settled", () => {
    expect(settleSuggestions([line(A, 0), line(B, 0)])).toEqual([]);
    expect(settleSuggestions([])).toEqual([]);
  });

  it("names both people with their email and membership", () => {
    expect(settleSuggestions([line(A, 1500), line(B, -1500)])).toEqual([
      {
        from: { userId: B, email: "b@example.test", isMember: true },
        to: { userId: A, email: "a@example.test", isMember: true },
        amountMinor: 1500,
      },
    ]);
  });

  it("marks a former member and settles them like anyone else", () => {
    const suggestions = settleSuggestions([line(A, 1000), line(B, 0), line(C, -1000, false)]);
    expect(suggestions).toHaveLength(1);
    expect(suggestions[0]!.from).toEqual({ userId: C, email: "c@example.test", isMember: false });
    expect(suggestions[0]!.to.userId).toBe(A);
  });

  it("settles every balance with the fewest transfers, in the engine's order", () => {
    const lines = [line(A, -500), line(B, 500), line(C, -300), line(D, 300)];
    const suggestions = settleSuggestions(lines);
    expect(suggestions.map((s) => [s.from.userId, s.to.userId, s.amountMinor])).toEqual([
      [A, B, 500],
      [C, D, 300],
    ]);
  });

  it("throws when the lines do not add up to 0", () => {
    expect(() => settleSuggestions([line(A, 1), line(B, 0)])).toThrow();
  });
});

describe("parseTransferChoice", () => {
  it("reads ids and an amount in minor units", () => {
    expect(parseTransferChoice({ from: A.toUpperCase(), to: B, amount: "1500" })).toEqual({
      fromUserId: A,
      toUserId: B,
      amountMinor: 1500,
    });
  });

  it.each([
    { from: "x", to: B, amount: "1" },
    { from: A, to: null, amount: "1" },
    { from: A, to: B, amount: "0" },
    { from: A, to: B, amount: "-5" },
    { from: A, to: B, amount: "1.50" },
    { from: A, to: B, amount: "0012" },
    { from: A, to: B, amount: "9".repeat(20) },
    { from: A, to: B, amount: undefined },
  ])("refuses malformed input %#", (input) => {
    expect(parseTransferChoice(input)).toBeNull();
  });
});

describe("findSuggestion", () => {
  const suggestions = settleSuggestions([line(A, 1500), line(B, -1500)]);

  it("finds a transfer that is still suggested", () => {
    expect(findSuggestion(suggestions, { fromUserId: B, toUserId: A, amountMinor: 1500 })).toBe(
      suggestions[0],
    );
  });

  it("refuses a changed amount, swapped people, an unknown pair and no choice", () => {
    expect(
      findSuggestion(suggestions, { fromUserId: B, toUserId: A, amountMinor: 1000 }),
    ).toBeNull();
    expect(
      findSuggestion(suggestions, { fromUserId: A, toUserId: B, amountMinor: 1500 }),
    ).toBeNull();
    expect(
      findSuggestion(suggestions, { fromUserId: C, toUserId: A, amountMinor: 1500 }),
    ).toBeNull();
    expect(findSuggestion(suggestions, null)).toBeNull();
    expect(findSuggestion([], { fromUserId: B, toUserId: A, amountMinor: 1500 })).toBeNull();
  });
});

describe("settlePath", () => {
  it("links to the confirm page with the transfer in the query, read back unchanged", () => {
    const suggestion: Suggestion = settleSuggestions([line(A, 1500), line(B, -1500)])[0]!;
    const path = settlePath("g1", suggestion);
    expect(path).toBe(`/groups/g1/settle?from=${B}&to=${A}&amount=1500`);
    const query = new URL(path, "http://localhost").searchParams;
    const choice = parseTransferChoice({
      from: query.get("from"),
      to: query.get("to"),
      amount: query.get("amount"),
    });
    expect(findSuggestion([suggestion], choice)).toBe(suggestion);
  });
});
