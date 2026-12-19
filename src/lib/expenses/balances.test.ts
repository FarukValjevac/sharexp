import { describe, expect, it } from "vitest";
import { MAX_AMOUNT_MINOR } from "@/lib/money";
import { computeBalances, type BalanceExpense } from "./balances";
import { MAX_SHARES, splitExpense, type SplitInput, type SplitMode } from "./split";

const [a, b, c] = ["user-a", "user-b", "user-c"];

describe("computeBalances", () => {
  it("is empty without expenses", () => {
    expect(computeBalances([])).toEqual(new Map());
  });

  it("credits the payer and debits each participant", () => {
    // 30.00 paid by a among a, b, c: a is owed 20.00, b and c owe 10.00 each.
    const balances = computeBalances([
      {
        paidBy: a,
        amountMinor: 3000,
        shares: [
          { userId: a, amountMinor: 1000 },
          { userId: b, amountMinor: 1000 },
          { userId: c, amountMinor: 1000 },
        ],
      },
    ]);
    expect(Object.fromEntries(balances)).toEqual({ [a]: 2000, [b]: -1000, [c]: -1000 });
  });

  it("handles a payer who does not share the expense", () => {
    const balances = computeBalances([
      {
        paidBy: a,
        amountMinor: 1000,
        shares: [
          { userId: b, amountMinor: 500 },
          { userId: c, amountMinor: 500 },
        ],
      },
    ]);
    expect(Object.fromEntries(balances)).toEqual({ [a]: 1000, [b]: -500, [c]: -500 });
  });

  it("adds expenses up and reaches zero when they cancel out", () => {
    const balances = computeBalances([
      { paidBy: a, amountMinor: 1000, shares: [{ userId: b, amountMinor: 1000 }] },
      { paidBy: b, amountMinor: 1000, shares: [{ userId: a, amountMinor: 1000 }] },
    ]);
    expect(Object.fromEntries(balances)).toEqual({ [a]: 0, [b]: 0 });
  });
});

/** mulberry32: a small seeded PRNG, so the random test is the same on every run. */
function prng(seed: number): () => number {
  let state = seed >>> 0;
  return () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = state;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

describe("splits and balances over random expenses", () => {
  const random = prng(20261219);
  const int = (min: number, max: number) => min + Math.floor(random() * (max - min + 1));
  const users = Array.from({ length: 8 }, (_, i) => `user-${i}`);
  const modes: SplitMode[] = ["even", "shares", "exact", "percent"];

  /** Splits `total` into `count` random non-negative integers (positive when `positive`). */
  function randomParts(total: number, count: number, positive: boolean): number[] {
    const offset = positive ? 1 : 0;
    const cuts = Array.from({ length: count - 1 }, () => int(0, total - offset * count)).sort(
      (x, y) => x - y,
    );
    const bounds = [0, ...cuts, total - offset * count];
    return bounds.slice(1).map((bound, i) => bound - bounds[i]! + offset);
  }

  function randomExpense(): SplitInput & { paidBy: string } {
    const count = int(1, users.length);
    const participants = [...users].sort(() => random() - 0.5).slice(0, count);
    const mode = modes[int(0, modes.length - 1)]!;
    const amountMinor =
      random() < 0.1 ? int(1, count * 2) : random() < 0.05 ? MAX_AMOUNT_MINOR : int(1, 500_000);
    const values =
      mode === "shares"
        ? participants.map(() => int(1, MAX_SHARES))
        : mode === "percent"
          ? randomParts(10_000, count, true)
          : mode === "exact"
            ? randomParts(amountMinor, count, false)
            : participants.map(() => undefined);
    return {
      paidBy: users[int(0, users.length - 1)]!,
      amountMinor,
      mode,
      participants: participants.map((userId, i) => ({ userId, value: values[i] })),
    };
  }

  it("every split adds up to its amount and all balances add up to 0", () => {
    const expenses: BalanceExpense[] = [];
    for (let i = 0; i < 1000; i++) {
      const input = randomExpense();
      const result = splitExpense(input);
      if (!result.ok) throw new Error(`refused ${JSON.stringify(input)}: ${result.error.code}`);
      const parts = result.shares.map((share) => share.amountMinor);
      expect(parts.every((part) => Number.isInteger(part) && part >= 0)).toBe(true);
      expect(parts.reduce((sum, part) => sum + part, 0)).toBe(input.amountMinor);
      expect(splitExpense(input)).toEqual(result);
      expenses.push({
        paidBy: input.paidBy,
        amountMinor: input.amountMinor,
        shares: result.shares,
      });
    }
    const balances = [...computeBalances(expenses).values()];
    expect(balances.every(Number.isInteger)).toBe(true);
    expect(balances.reduce((sum, balance) => sum + balance, 0)).toBe(0);
  });
});
