import { describe, expect, it } from "vitest";
import {
  inJoinOrder,
  splitExpense,
  type SplitInput,
  type SplitMode,
  splitProportional,
} from "./split";

const [a, b, c, d] = ["user-a", "user-b", "user-c", "user-d"];

const people = (...userIds: string[]) => userIds.map((userId) => ({ userId }));
const withValues = (...pairs: [string, number][]) =>
  pairs.map(([userId, value]) => ({ userId, value }));

function amounts(input: SplitInput): number[] {
  const result = splitExpense(input);
  if (!result.ok) throw new Error(`refused: ${JSON.stringify(result.error)}`);
  const parts = result.shares.map((share) => share.amountMinor);
  expect(parts.reduce((sum, part) => sum + part, 0)).toBe(input.amountMinor);
  expect(result.shares.map((share) => share.userId)).toEqual(
    input.participants.map((p) => p.userId),
  );
  return parts;
}

describe("splitExpense: even", () => {
  it("splits 100.00 among three as 33.34 + 33.33 + 33.33", () => {
    expect(amounts({ amountMinor: 10000, mode: "even", participants: people(a, b, c) })).toEqual([
      3334, 3333, 3333,
    ]);
  });

  it("gives 0.01 among three to the first participant only", () => {
    expect(amounts({ amountMinor: 1, mode: "even", participants: people(a, b, c) })).toEqual([
      1, 0, 0,
    ]);
  });

  it("gives leftover cents in the given order, so the order of participants decides", () => {
    expect(amounts({ amountMinor: 1000, mode: "even", participants: people(c, a, b) })).toEqual([
      334, 333, 333,
    ]);
    expect(amounts({ amountMinor: 1002, mode: "even", participants: people(a, b, c, d) })).toEqual([
      251, 251, 250, 250,
    ]);
  });

  it("gives everything to a single participant", () => {
    expect(amounts({ amountMinor: 4321, mode: "even", participants: people(b) })).toEqual([4321]);
  });

  it("ignores values in even mode", () => {
    expect(
      amounts({ amountMinor: 900, mode: "even", participants: withValues([a, 5], [b, 1]) }),
    ).toEqual([450, 450]);
  });
});

describe("splitExpense: shares", () => {
  it("splits 10.00 at 2:1:1 as 5.00 + 2.50 + 2.50", () => {
    expect(
      amounts({
        amountMinor: 1000,
        mode: "shares",
        participants: withValues([a, 2], [b, 1], [c, 1]),
      }),
    ).toEqual([500, 250, 250]);
  });

  it("gives leftover cents to the largest remainder first", () => {
    // 10.00 at 4:2:1 → 571.43, 285.71, 142.86 → floors 571, 285, 142 (998), two cents left;
    // remainders 3/7 (a), 5/7 (b), 6/7 (c): c and b get one each, a, though first, none.
    expect(
      amounts({
        amountMinor: 1000,
        mode: "shares",
        participants: withValues([a, 4], [b, 2], [c, 1]),
      }),
    ).toEqual([571, 286, 143]);
  });

  it("breaks equal remainders in participant order", () => {
    // 1.00 at 1:1:1:3 → 16.66… each for the ones, 50 for the three; floors 16,16,16,50 = 98,
    // two cents left, the three equal remainders go to a and b.
    expect(
      amounts({
        amountMinor: 100,
        mode: "shares",
        participants: withValues([a, 1], [b, 1], [c, 1], [d, 3]),
      }),
    ).toEqual([17, 17, 16, 50]);
  });

  it.each([0, -1, 1.5, 1001, Number.NaN, undefined])("refuses the share %j", (value) => {
    expect(
      splitExpense({
        amountMinor: 1000,
        mode: "shares",
        participants: [
          { userId: a, value: 1 },
          { userId: b, value },
        ],
      }),
    ).toEqual({ ok: false, error: { code: "share_invalid", userId: b } });
  });
});

describe("splitExpense: percent", () => {
  it("splits 100.00 at 33.33/33.33/33.34 % exactly", () => {
    expect(
      amounts({
        amountMinor: 10000,
        mode: "percent",
        participants: withValues([a, 3333], [b, 3333], [c, 3334]),
      }),
    ).toEqual([3333, 3333, 3334]);
  });

  it("splits an amount that leaves remainders by largest remainder", () => {
    // 10.00 at 33.33/33.33/33.34 %: 333.3, 333.3, 333.4 → floors 333, 333, 333, one cent left,
    // c has the largest remainder.
    expect(
      amounts({
        amountMinor: 1000,
        mode: "percent",
        participants: withValues([a, 3333], [b, 3333], [c, 3334]),
      }),
    ).toEqual([333, 333, 334]);
    // 0.05 at 50/50 %: 2.5 each, one cent left, equal remainders → the first.
    expect(
      amounts({
        amountMinor: 5,
        mode: "percent",
        participants: withValues([a, 5000], [b, 5000]),
      }),
    ).toEqual([3, 2]);
  });

  it("refuses percentages that do not add up to 100 %", () => {
    expect(
      splitExpense({
        amountMinor: 1000,
        mode: "percent",
        participants: withValues([a, 3333], [b, 3333], [c, 3333]),
      }),
    ).toEqual({ ok: false, error: { code: "percent_sum", totalBasisPoints: 9999 } });
    expect(
      splitExpense({
        amountMinor: 1000,
        mode: "percent",
        participants: withValues([a, 6000], [b, 6000]),
      }),
    ).toEqual({ ok: false, error: { code: "percent_sum", totalBasisPoints: 12000 } });
  });

  it.each([0, -100, 10001, 12.5, undefined])("refuses the percentage %j", (value) => {
    expect(
      splitExpense({
        amountMinor: 1000,
        mode: "percent",
        participants: [{ userId: a, value }],
      }),
    ).toEqual({ ok: false, error: { code: "percent_invalid", userId: a } });
  });
});

describe("splitExpense: exact", () => {
  it("keeps amounts that add up to the total, zero included", () => {
    expect(
      amounts({
        amountMinor: 1000,
        mode: "exact",
        participants: withValues([a, 700], [b, 300], [c, 0]),
      }),
    ).toEqual([700, 300, 0]);
  });

  it("refuses amounts that do not add up and reports the difference", () => {
    expect(
      splitExpense({
        amountMinor: 1000,
        mode: "exact",
        participants: withValues([a, 700], [b, 250]),
      }),
    ).toEqual({ ok: false, error: { code: "exact_sum", differenceMinor: 50 } });
    expect(
      splitExpense({
        amountMinor: 1000,
        mode: "exact",
        participants: withValues([a, 700], [b, 301]),
      }),
    ).toEqual({ ok: false, error: { code: "exact_sum", differenceMinor: -1 } });
  });

  it.each([-1, 0.5, undefined])("refuses the exact amount %j", (value) => {
    expect(
      splitExpense({ amountMinor: 1000, mode: "exact", participants: [{ userId: a, value }] }),
    ).toEqual({ ok: false, error: { code: "exact_invalid", userId: a } });
  });
});

describe("splitExpense: input checks", () => {
  const modes: SplitMode[] = ["even", "shares", "exact", "percent"];

  it.each(modes)("refuses no participants in %s mode", (mode) => {
    expect(splitExpense({ amountMinor: 1000, mode, participants: [] })).toEqual({
      ok: false,
      error: { code: "no_participants" },
    });
  });

  it("refuses a participant listed twice", () => {
    expect(
      splitExpense({ amountMinor: 1000, mode: "even", participants: people(a, b, a) }),
    ).toEqual({ ok: false, error: { code: "duplicate_participant", userId: a } });
  });

  it.each([0, -100, 1.5, Number.NaN])("refuses the amount %j", (amountMinor) => {
    expect(splitExpense({ amountMinor, mode: "even", participants: people(a) })).toEqual({
      ok: false,
      error: { code: "amount_not_positive" },
    });
  });

  it("refuses an amount above the maximum and accepts the maximum", () => {
    expect(
      splitExpense({ amountMinor: 1_000_000_001, mode: "even", participants: people(a) }),
    ).toEqual({ ok: false, error: { code: "amount_too_large" } });
    expect(
      amounts({ amountMinor: 1_000_000_000, mode: "even", participants: people(a, b, c) }),
    ).toEqual([333333334, 333333333, 333333333]);
  });

  it("gives the same output for the same input", () => {
    const input: SplitInput = {
      amountMinor: 1001,
      mode: "shares",
      participants: withValues([a, 3], [b, 7], [c, 3]),
    };
    const first = splitExpense(input);
    for (let i = 0; i < 20; i++) expect(splitExpense(input)).toEqual(first);
  });
});

describe("splitProportional", () => {
  const sum = (parts: number[]) => parts.reduce((total, part) => total + part, 0);

  it("gives leftover cents to the largest remainders", () => {
    // 4623.5, 2774.1 and 1849.4: the one leftover cent goes to the remainder .5.
    expect(splitProportional(9247, [5000, 3000, 2000])).toEqual([4624, 2774, 1849]);
  });

  it("gives leftover cents on equal remainders in the given order", () => {
    expect(splitProportional(100, [1, 1, 1])).toEqual([34, 33, 33]);
    expect(splitProportional(102, [1, 1, 1, 1])).toEqual([26, 26, 25, 25]);
    expect(splitProportional(7, [2, 1, 2])).toEqual([3, 1, 3]);
  });

  it("gives nothing to a weight of 0", () => {
    expect(splitProportional(10, [0, 1, 1, 1])).toEqual([0, 4, 3, 3]);
    expect(splitProportional(1, [1, 0])).toEqual([1, 0]);
  });

  it("splits a total of 0 into zeros", () => {
    expect(splitProportional(0, [3, 1])).toEqual([0, 0]);
  });

  it("stays exact where total × weight exceeds 2^53", () => {
    // 999999999 × 999999999 / 1e9 = 999999998.000000001: floor 999999998, tiny remainder; the
    // second part 0.999999999 has the larger remainder and gets the leftover unit.
    expect(splitProportional(999_999_999, [999_999_999, 1])).toEqual([999_999_998, 1]);
  });

  it.each([
    [1, [1]],
    [1001, [3, 7, 3]],
    [92_47, [100_00, 0, 33_33]],
    [1_000_000_000, [1_000_000_000, 999_999_999, 1, 7]],
  ])("sums to the total %i for weights %j", (total, weights) => {
    const parts = splitProportional(total, weights);
    expect(sum(parts)).toBe(total);
    expect(parts).toHaveLength(weights.length);
    expect(parts.every((part) => Number.isSafeInteger(part) && part >= 0)).toBe(true);
  });

  it("matches splitExpense for the same weights", () => {
    const result = splitExpense({
      amountMinor: 1001,
      mode: "shares",
      participants: withValues([a, 3], [b, 7], [c, 3]),
    });
    expect(result.ok && result.shares.map((share) => share.amountMinor)).toEqual(
      splitProportional(1001, [3, 7, 3]),
    );
  });

  it.each([
    ["no weights", 100, []],
    ["only zero weights", 100, [0, 0]],
    ["a negative weight", 100, [2, -1]],
    ["a fractional weight", 100, [1.5, 1]],
    ["a negative total", -1, [1]],
    ["a fractional total", 1.5, [1]],
  ])("refuses %s with a fixed error", (_, total, weights) => {
    expect(() => splitProportional(total, weights)).toThrow("Cannot split in proportion");
  });
});

describe("inJoinOrder", () => {
  // Join order deliberately differs from id order.
  const members = ["m3", "m1", "m2"];

  it("orders current members by join order", () => {
    expect(inJoinOrder(["m2", "m1", "m3"], members)).toEqual(["m3", "m1", "m2"]);
  });

  it("puts people who are no longer members after current members, by user id", () => {
    expect(inJoinOrder(["x9", "m2", "x1", "m3"], members)).toEqual(["m3", "m2", "x1", "x9"]);
  });

  it("decides who gets the leftover cent of an even split", () => {
    const participants = inJoinOrder(["m1", "m3", "m2"], members).map((userId) => ({ userId }));
    const result = splitExpense({ amountMinor: 100, mode: "even", participants });
    expect(result).toEqual({
      ok: true,
      shares: [
        { userId: "m3", amountMinor: 34 },
        { userId: "m1", amountMinor: 33 },
        { userId: "m2", amountMinor: 33 },
      ],
    });
  });

  it("does not change its input", () => {
    const ids = ["m2", "m3"];
    inJoinOrder(ids, members);
    expect(ids).toEqual(["m2", "m3"]);
  });
});
