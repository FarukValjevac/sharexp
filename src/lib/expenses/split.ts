import { FULL_PERCENT_BASIS_POINTS, MAX_AMOUNT_MINOR, MIN_AMOUNT_MINOR } from "@/lib/money";

export const SPLIT_MODES = ["even", "shares", "exact", "percent"] as const;

/**
 * How an expense is shared:
 * - `even`: equal parts.
 * - `shares`: in proportion to whole numbers (2:1:1), each 1 to `MAX_SHARES`.
 * - `exact`: each participant's amount in minor units, together exactly the expense amount.
 * - `percent`: basis points (hundredths of a percent, 33.33 % = 3333), together exactly 100 %.
 */
export type SplitMode = (typeof SPLIT_MODES)[number];

export const MAX_SHARES = 1000;

export function isSplitMode(value: unknown): value is SplitMode {
  return typeof value === "string" && (SPLIT_MODES as readonly string[]).includes(value);
}

/** One person sharing the expense. `value` is the input of the mode; `even` ignores it. */
export type SplitParticipant = { userId: string; value?: number };

export type SplitInput = {
  amountMinor: number;
  mode: SplitMode;
  /** In the order that receives leftover cents on ties: the group's join order, earliest first. */
  participants: readonly SplitParticipant[];
};

export type Share = { userId: string; amountMinor: number };

/** Why a split was refused. Codes, not text: the UI maps them to translated messages. */
export type SplitError =
  | { code: "no_participants" }
  | { code: "duplicate_participant"; userId: string }
  | { code: "amount_not_positive" }
  | { code: "amount_too_large" }
  | { code: "share_invalid"; userId: string }
  | { code: "percent_invalid"; userId: string }
  /** `totalBasisPoints`: what the percentages add up to instead of 10000. */
  | { code: "percent_sum"; totalBasisPoints: number }
  | { code: "exact_invalid"; userId: string }
  /** `differenceMinor`: expense amount minus the sum of the exact amounts (negative when over). */
  | { code: "exact_sum"; differenceMinor: number };

export type SplitResult = { ok: true; shares: Share[] } | { ok: false; error: SplitError };

const isWhole = (value: number | undefined): value is number =>
  typeof value === "number" && Number.isSafeInteger(value);

/**
 * Splits `amountMinor` among the participants. The parts are integers and always add up to the
 * amount exactly. The same input always gives the same output.
 *
 * Rounding rule (`even`, `shares`, `percent`):
 * 1. Each participant gets the floor of their exact share: amount × weight ÷ total weight, in
 *    minor units.
 * 2. What is left (fewer cents than there are participants) goes one cent each to the participants
 *    with the largest fractional remainder.
 * 3. Equal remainders go in the order of `participants`, which callers pass in the group's join
 *    order (earliest first, then user id; former members after current ones). For `even` every
 *    remainder is equal, so the leftover cents go to the earliest members.
 *
 * Example: 100.00 among three is 33.34 + 33.33 + 33.33. The computed parts are stored with the
 * expense, so later membership changes never change an old expense.
 */
export function splitExpense({ amountMinor, mode, participants }: SplitInput): SplitResult {
  if (participants.length === 0) return fail({ code: "no_participants" });
  const seen = new Set<string>();
  for (const { userId } of participants) {
    if (seen.has(userId)) return fail({ code: "duplicate_participant", userId });
    seen.add(userId);
  }
  if (!isWhole(amountMinor) || amountMinor < MIN_AMOUNT_MINOR) {
    return fail({ code: "amount_not_positive" });
  }
  if (amountMinor > MAX_AMOUNT_MINOR) return fail({ code: "amount_too_large" });

  switch (mode) {
    case "even":
      return distribute(
        amountMinor,
        participants.map(({ userId }) => ({ userId, weight: 1 })),
      );
    case "shares": {
      for (const { userId, value } of participants) {
        if (!isWhole(value) || value < 1 || value > MAX_SHARES) {
          return fail({ code: "share_invalid", userId });
        }
      }
      return distribute(
        amountMinor,
        participants.map(({ userId, value }) => ({ userId, weight: value! })),
      );
    }
    case "percent": {
      let total = 0;
      for (const { userId, value } of participants) {
        if (!isWhole(value) || value < 1 || value > FULL_PERCENT_BASIS_POINTS) {
          return fail({ code: "percent_invalid", userId });
        }
        total += value;
      }
      if (total !== FULL_PERCENT_BASIS_POINTS) {
        return fail({ code: "percent_sum", totalBasisPoints: total });
      }
      return distribute(
        amountMinor,
        participants.map(({ userId, value }) => ({ userId, weight: value! })),
      );
    }
    case "exact": {
      let total = 0;
      for (const { userId, value } of participants) {
        if (!isWhole(value) || value < 0 || value > MAX_AMOUNT_MINOR) {
          return fail({ code: "exact_invalid", userId });
        }
        total += value;
      }
      if (total !== amountMinor) {
        return fail({ code: "exact_sum", differenceMinor: amountMinor - total });
      }
      return {
        ok: true,
        shares: participants.map(({ userId, value }) => ({ userId, amountMinor: value! })),
      };
    }
  }
}

/**
 * Puts the participants of an expense in the order `splitExpense` hands out tied leftover cents in:
 * current members in join order (`memberIds` as `listMembers` returns them: joined earliest first,
 * then by user id), then people who are no longer members, by user id.
 */
export function inJoinOrder(userIds: readonly string[], memberIds: readonly string[]): string[] {
  const rank = new Map(memberIds.map((id, index) => [id, index]));
  return [...userIds].sort((a, b) => {
    const ra = rank.get(a);
    const rb = rank.get(b);
    if (ra !== undefined && rb !== undefined) return ra - rb;
    if (ra !== undefined) return -1;
    if (rb !== undefined) return 1;
    return a < b ? -1 : a > b ? 1 : 0;
  });
}

function fail(error: SplitError): SplitResult {
  return { ok: false, error };
}

/**
 * Splits `totalMinor` in proportion to `weights`; the integer parts always add up to the total.
 * The rule of `splitExpense`: each part is the floor of total × weight ÷ sum of weights, then the
 * leftover minor units go one each to the largest remainders, equal remainders in the given order.
 * A weight of 0 always gets 0. Computed with `BigInt`, so large totals and weights (such as exact
 * parts of up to `MAX_AMOUNT_MINOR` used as weights) stay exact.
 *
 * Throws a fixed error unless the total is a whole number of at least 0 and the weights are whole
 * numbers of at least 0, at least one above 0: callers check their input first.
 */
export function splitProportional(totalMinor: number, weights: readonly number[]): number[] {
  const valid =
    Number.isSafeInteger(totalMinor) &&
    totalMinor >= 0 &&
    weights.every((weight) => Number.isSafeInteger(weight) && weight >= 0) &&
    weights.some((weight) => weight > 0);
  if (!valid) throw new Error("Cannot split in proportion");

  const total = BigInt(totalMinor);
  const totalWeight = weights.reduce((sum, weight) => sum + BigInt(weight), 0n);
  const parts = weights.map((weight, index) => {
    const product = total * BigInt(weight);
    return { index, amount: product / totalWeight, remainder: product % totalWeight };
  });
  let leftover = total - parts.reduce((sum, part) => sum + part.amount, 0n);
  const order = [...parts].sort((a, b) =>
    a.remainder === b.remainder ? a.index - b.index : a.remainder > b.remainder ? -1 : 1,
  );
  for (const part of order) {
    if (leftover === 0n) break;
    part.amount += 1n;
    leftover -= 1n;
  }
  return parts.map((part) => Number(part.amount));
}

/** `splitProportional` with each participant's weight. */
function distribute(
  amountMinor: number,
  weighted: readonly { userId: string; weight: number }[],
): SplitResult {
  const parts = splitProportional(
    amountMinor,
    weighted.map(({ weight }) => weight),
  );
  return {
    ok: true,
    shares: weighted.map(({ userId }, index) => ({ userId, amountMinor: parts[index] ?? 0 })),
  };
}
