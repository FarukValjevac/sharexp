// From an expense as entered to what is stored: the total and shares in the group's home currency,
// together with the amount as entered and the exchange rates used. Pure.
import { MAX_AMOUNT_MINOR, MIN_AMOUNT_MINOR } from "@/lib/money";
import { convertMinor } from "@/lib/rates/convert";
import { isEcbCurrency } from "@/lib/rates/ecb-currencies";
import type { ExpenseEntry } from "./expense-form";
import type { ExpenseWrite } from "./records";
import { splitProportional } from "./split";

/** The two rates a conversion used, as decimal strings per euro (EUR is `"1"`), and their day. */
export type RatesUsed = {
  /** The day the rates were published, `YYYY-MM-DD`; can be before the expense date. */
  rateDate: string;
  fromPerEur: string;
  toPerEur: string;
};

/** An entered amount converted: `amountMinor` is the total in the home currency `currency`. */
export type Conversion = RatesUsed & { amountMinor: number; currency: string };

/** The amount as entered and the rates used, kept so the converted amount is never recomputed. */
export type ExpenseOriginal = RatesUsed & { amountMinor: number; currency: string };

/**
 * An expense ready to store: total and shares in the home currency `currency` (the shares add up to
 * the total), each share's `inputValue` as entered (exact parts in the original currency).
 */
export type ConvertedExpense = ExpenseWrite & { currency: string; original: ExpenseOriginal };

/** Why a converted total cannot be stored; the form shows it at the amount field. */
export type ConversionError = "converted_zero" | "converted_too_large";

export type ConversionResult =
  { ok: true; data: ConvertedExpense } | { ok: false; error: ConversionError };

/**
 * Applies a conversion to an entered expense. The home total is `conversion.amountMinor`; the home
 * shares split it in proportion to the shares in the original currency (`splitProportional`: floor,
 * leftover cents to the largest remainders, ties in participant order), so they always add up to
 * the converted total. A total below 1 or above `MAX_AMOUNT_MINOR` is refused.
 */
export function toHomeCurrency(entry: ExpenseEntry, conversion: Conversion): ConversionResult {
  const total = conversion.amountMinor;
  if (!Number.isSafeInteger(total) || total < 0) throw new Error("Conversion is not valid");
  if (total < MIN_AMOUNT_MINOR) return { ok: false, error: "converted_zero" };
  if (total > MAX_AMOUNT_MINOR) return { ok: false, error: "converted_too_large" };

  const parts = splitProportional(
    total,
    entry.shares.map((share) => share.amountMinor),
  );
  return {
    ok: true,
    data: {
      description: entry.description,
      amountMinor: total,
      currency: conversion.currency,
      spentOn: entry.spentOn,
      paidBy: entry.paidBy,
      splitMode: entry.splitMode,
      shares: entry.shares.map((share, index) => ({
        userId: share.userId,
        amountMinor: parts[index] ?? 0,
        inputValue: share.inputValue,
      })),
      original: {
        amountMinor: entry.amountMinor,
        currency: entry.currency,
        rateDate: conversion.rateDate,
        fromPerEur: conversion.fromPerEur,
        toPerEur: conversion.toPerEur,
      },
    },
  };
}

/**
 * An expense entered in the home currency: stored as entered, the original the same amount, both
 * rates `"1"` and the rate date the expense date. Never needs an exchange rate.
 */
export function sameCurrency(entry: ExpenseEntry): ConvertedExpense {
  return {
    description: entry.description,
    amountMinor: entry.amountMinor,
    currency: entry.currency,
    spentOn: entry.spentOn,
    paidBy: entry.paidBy,
    splitMode: entry.splitMode,
    shares: entry.shares.map((share) => ({ ...share })),
    original: {
      amountMinor: entry.amountMinor,
      currency: entry.currency,
      rateDate: entry.spentOn,
      fromPerEur: "1",
      toPerEur: "1",
    },
  };
}

/** An amount as entered and the expense date: what decides the rate of a conversion. */
export type EnteredAmount = { amountMinor: number; currency: string; spentOn: string };

/**
 * On edit: true when the original amount, currency and date are unchanged, so the stored rates and
 * converted total are kept (`storedConversion`) and only the split is redone. Anything else
 * converts again with the current rates.
 */
export function keepsConversion(stored: EnteredAmount, next: EnteredAmount): boolean {
  return (
    stored.amountMinor === next.amountMinor &&
    stored.currency === next.currency &&
    stored.spentOn === next.spentOn
  );
}

/**
 * What turning an entered expense into a stored one needs: `same` for the home currency (no rate),
 * `keep` on edit when the amount as entered, currency and date are unchanged (the stored conversion),
 * `unavailable` when the ECB publishes no rate for one of the two currencies, `lookup` otherwise.
 */
export type ConversionPlan =
  | { kind: "same" }
  | { kind: "keep"; conversion: Conversion }
  | { kind: "unavailable" }
  | { kind: "lookup" };

export function planConversion({
  entry,
  home,
  stored,
}: {
  entry: EnteredAmount;
  home: string;
  /** The expense being edited, if any. */
  stored?: { amountMinor: number; currency: string; spentOn: string; original: ExpenseOriginal };
}): ConversionPlan {
  if (entry.currency === home) return { kind: "same" };
  if (
    stored &&
    stored.currency === home &&
    keepsConversion({ ...stored.original, spentOn: stored.spentOn }, entry)
  ) {
    return { kind: "keep", conversion: storedConversion(stored) };
  }
  return isEcbCurrency(entry.currency) && isEcbCurrency(home)
    ? { kind: "lookup" }
    : { kind: "unavailable" };
}

/**
 * Converts an entered expense into the home currency with the given ECB rates (`convertMinor`:
 * exact, rounded half away from zero once) and applies it (`toHomeCurrency`). A result beyond the
 * safe integer range is refused like any total above `MAX_AMOUNT_MINOR`.
 */
export function convertWithRates(
  entry: ExpenseEntry,
  home: string,
  rates: RatesUsed,
): ConversionResult {
  let amountMinor: number;
  try {
    amountMinor = convertMinor({
      amountMinor: entry.amountMinor,
      from: entry.currency,
      to: home,
      fromPerEur: rates.fromPerEur,
      toPerEur: rates.toPerEur,
    });
  } catch (error) {
    if (error instanceof RangeError && error.message === "Converted amount out of range") {
      return { ok: false, error: "converted_too_large" };
    }
    throw error;
  }
  return toHomeCurrency(entry, { ...rates, amountMinor, currency: home });
}

/** The conversion a stored expense was saved with: its home total and the rates it used. */
export function storedConversion(stored: {
  amountMinor: number;
  currency: string;
  original: RatesUsed;
}): Conversion {
  return {
    amountMinor: stored.amountMinor,
    currency: stored.currency,
    rateDate: stored.original.rateDate,
    fromPerEur: stored.original.fromPerEur,
    toPerEur: stored.original.toPerEur,
  };
}
