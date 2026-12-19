import { describe, expect, it } from "vitest";
import { EXACT_LIMIT, suggestTransfers, type Transfer } from "./transfers";

const balancesOf = (entries: Record<string, number>) => new Map(Object.entries(entries));

/** Applies the transfers (from +amount, to -amount) and returns the balances left over. */
function apply(balances: ReadonlyMap<string, number>, transfers: readonly Transfer[]) {
  const left = new Map(balances);
  for (const { from, to, amountMinor } of transfers) {
    left.set(from, left.get(from)! + amountMinor);
    left.set(to, left.get(to)! - amountMinor);
  }
  return left;
}

function expectSettles(balances: ReadonlyMap<string, number>, transfers: readonly Transfer[]) {
  expect([...apply(balances, transfers).values()].every((balance) => balance === 0)).toBe(true);
  expect(transfers.every((t) => Number.isInteger(t.amountMinor) && t.amountMinor > 0)).toBe(true);
  const nonZero = [...balances.values()].filter((balance) => balance !== 0).length;
  expect(transfers.length).toBeLessThanOrEqual(Math.max(0, nonZero - 1));
}

/** The minimum number of transfers, found independently: try every zero-sum group with the first person. */
function bruteForceMinimum(values: readonly number[]): number {
  const nonZero = values.filter((value) => value !== 0);
  const mostGroups = (rest: readonly number[]): number => {
    if (rest.length === 0) return 0;
    const [first, ...others] = rest as [number, ...number[]];
    let most = 0;
    for (let pick = 0; pick < 1 << others.length; pick++) {
      let sum = first;
      for (let i = 0; i < others.length; i++) if (pick & (1 << i)) sum += others[i]!;
      if (sum !== 0) continue;
      const remaining = others.filter((_, i) => !(pick & (1 << i)));
      most = Math.max(most, 1 + mostGroups(remaining));
    }
    return most;
  };
  return nonZero.length - mostGroups(nonZero);
}

describe("suggestTransfers", () => {
  it("suggests nothing when everyone is settled", () => {
    expect(suggestTransfers(new Map())).toEqual([]);
    expect(suggestTransfers(balancesOf({ a: 0, b: 0 }))).toEqual([]);
  });

  it("skips a settled person in a chain: A owes C directly", () => {
    expect(suggestTransfers(balancesOf({ a: -10, b: 0, c: 10 }))).toEqual([
      { from: "a", to: "c", amountMinor: 10 },
    ]);
  });

  it("keeps two independent pairs apart", () => {
    expect(suggestTransfers(balancesOf({ a: -500, b: 500, c: -300, d: 300 }))).toEqual([
      { from: "a", to: "b", amountMinor: 500 },
      { from: "c", to: "d", amountMinor: 300 },
    ]);
  });

  it("finds the minimum where largest-debtor-pays-largest-creditor needs one more", () => {
    // Greedy: a pays b 4, c pays d 3, a pays e 2, c pays e 1 (4 transfers). Minimum: {c, b} and {a, d, e}.
    const balances = balancesOf({ a: -6, b: 4, c: -4, d: 3, e: 3 });
    const transfers = suggestTransfers(balances);
    expect(transfers).toEqual([
      { from: "a", to: "d", amountMinor: 3 },
      { from: "a", to: "e", amountMinor: 3 },
      { from: "c", to: "b", amountMinor: 4 },
    ]);
    expectSettles(balances, transfers);
  });

  it("gives the same list whatever the order of the map", () => {
    const entries: [string, number][] = [
      ["u3", -250],
      ["u1", 100],
      ["u4", 400],
      ["u2", -250],
      ["u5", 0],
    ];
    const expected = suggestTransfers(new Map(entries));
    expect(suggestTransfers(new Map([...entries].reverse()))).toEqual(expected);
    expect(
      suggestTransfers(new Map([entries[2]!, entries[0]!, entries[4]!, entries[1]!, entries[3]!])),
    ).toEqual(expected);
    const sorted = [...expected].sort((x, y) => (x.from + x.to < y.from + y.to ? -1 : 1));
    expect(expected).toEqual(sorted);
  });

  it("breaks ties between equal debts by user id", () => {
    expect(suggestTransfers(balancesOf({ b: -5, a: -5, c: 10 }))).toEqual([
      { from: "a", to: "c", amountMinor: 5 },
      { from: "b", to: "c", amountMinor: 5 },
    ]);
  });

  it("falls back to largest debtor pays largest creditor above the exact limit", () => {
    // 2 * EXACT_LIMIT people in matching pairs: the fallback pays each pair directly.
    const entries: [string, number][] = [];
    for (let i = 0; i < EXACT_LIMIT; i++) {
      const id = String(i).padStart(2, "0");
      entries.push([`d${id}`, -(i + 1) * 100], [`c${id}`, (i + 1) * 100 + 1]);
    }
    entries.push(["z", -EXACT_LIMIT]);
    const balances = new Map(entries);
    const transfers = suggestTransfers(balances);
    expectSettles(balances, transfers);
    expect(transfers).toContainEqual({ from: "d15", to: "c15", amountMinor: 1600 });
  });

  it("settles 16 people exactly in well under a second", () => {
    const balances = new Map<string, number>();
    for (let i = 0; i < 15; i++) balances.set(`u${i}`, (i % 2 ? 1 : -1) * (i * 37 + 11));
    balances.set("u15", -[...balances.values()].reduce((sum, value) => sum + value, 0));
    const start = performance.now();
    const transfers = suggestTransfers(balances);
    expect(performance.now() - start).toBeLessThan(1000);
    expectSettles(balances, transfers);
    expect(transfers).toHaveLength(bruteForceMinimum([...balances.values()]));
  });

  it("refuses balances that do not add up to 0 or are not integers", () => {
    expect(() => suggestTransfers(balancesOf({ a: -10, b: 9 }))).toThrow();
    expect(() => suggestTransfers(balancesOf({ a: 5 }))).toThrow();
    expect(() => suggestTransfers(balancesOf({ a: -0.5, b: 0.5 }))).toThrow();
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

describe("suggestTransfers over random groups", () => {
  const random = prng(46);
  const int = (min: number, max: number) => min + Math.floor(random() * (max - min + 1));

  /** 1-20 people with balances adding up to 0; small amounts and zeros make zero-sum groups likely. */
  function randomBalances(): Map<string, number> {
    const people = int(1, 20);
    const range = random() < 0.5 ? 5 : 100_000;
    const balances = new Map<string, number>();
    let sum = 0;
    for (let i = 0; i < people - 1; i++) {
      const balance = random() < 0.15 ? 0 : int(-range, range);
      balances.set(`user-${String(i).padStart(2, "0")}`, balance);
      sum += balance;
    }
    balances.set(`user-${String(people - 1).padStart(2, "0")}`, -sum);
    return balances;
  }

  it("zeroes every balance within the bound and matches the brute-force minimum up to 8 people", () => {
    for (let run = 0; run < 600; run++) {
      const balances = randomBalances();
      const transfers = suggestTransfers(balances);
      expectSettles(balances, transfers);
      if (balances.size <= 8) {
        expect(transfers).toHaveLength(bruteForceMinimum([...balances.values()]));
      }
    }
  });
});
