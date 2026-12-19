/**
 * Money in sharexp is an integer number of minor units (cents) plus an ISO 4217 code. Text from a
 * form is parsed here once, digit by digit, and never goes through a floating-point number.
 */

/** Smallest amount of an expense, in minor units (0.01 EUR). */
export const MIN_AMOUNT_MINOR = 1;
/** Largest amount of an expense, in minor units (10,000,000.00 EUR); fits a Postgres `integer`. */
export const MAX_AMOUNT_MINOR = 1_000_000_000;

/** 100.00 % in basis points (hundredths of a percent). */
export const FULL_PERCENT_BASIS_POINTS = 10_000;

/**
 * How many minor digits `currency` has: 2 for EUR, 0 for JPY, 3 for KWD. Throws a `RangeError` only
 * for a malformed code (not three letters); a well-formed but unknown code gets 2.
 */
export function minorDigits(currency: string): number {
  const options = new Intl.NumberFormat("en", { style: "currency", currency }).resolvedOptions();
  return options.maximumFractionDigits ?? 2;
}

/**
 * Writes an integer scaled by 10^digits as a plain decimal string ("30.50" for 3050 with 2 digits),
 * digit by digit, never through a division. `parseAmount` reads it back.
 */
export function minorToDecimal(amountMinor: number, digits: number): string {
  const text = String(Math.abs(amountMinor)).padStart(digits + 1, "0");
  const integer = text.slice(0, text.length - digits);
  const fraction = text.slice(text.length - digits);
  return `${amountMinor < 0 ? "-" : ""}${integer}${digits > 0 ? `.${fraction}` : ""}`;
}

/**
 * Formats minor units as money in `locale` ("€1,234.50", "1.234,50 €"). The amount goes to
 * `Intl.NumberFormat` as an exact decimal string, never through a division.
 */
export function formatMoney(
  amountMinor: number,
  currency: string,
  locale: string,
  /** `code` shows the ISO code ("USD 100.00"), where a symbol like "$" would be ambiguous. */
  display: "symbol" | "code" = "symbol",
): string {
  const decimal = minorToDecimal(amountMinor, minorDigits(currency));
  return new Intl.NumberFormat(locale, {
    style: "currency",
    currency,
    currencyDisplay: display,
  }).format(decimal as Intl.StringNumericLiteral);
}

export type AmountError = "invalid" | "too_many_decimals" | "not_positive" | "too_large";

export type ParseResult<T extends string, E> =
  ({ ok: true } & Record<T, number>) | { ok: false; error: E };

// Digits, then optionally one `.` or `,` and more digits. No signs, no thousands separators.
const DECIMAL = /^(\d*)(?:[.,](\d*))?$/;
// More integer digits than this is far above any limit; stop before the number gets imprecise.
const MAX_INTEGER_DIGITS = 15;

type Decimal = { negative: boolean; integer: string; fraction: string };

function splitDecimal(input: string): Decimal | null {
  let text = input.trim();
  const negative = text.startsWith("-");
  if (negative) text = text.slice(1).trimStart();
  const match = DECIMAL.exec(text);
  if (!match) return null;
  const integer = match[1] ?? "";
  const fraction = match[2] ?? "";
  if (integer === "" && fraction === "") return null;
  return { negative, integer, fraction };
}

/** `integer` and `fraction` digits as an integer scaled by 10^digits (fraction already ≤ digits long). */
function scaled({ integer, fraction }: Decimal, digits: number): number {
  const whole = integer.replace(/^0+/, "");
  if (whole.length > MAX_INTEGER_DIGITS) return Number.POSITIVE_INFINITY;
  return Number((whole || "0") + fraction.padEnd(digits, "0"));
}

/**
 * Parses an amount typed by a person ("12.50", "12,5", "1000") into minor units of `currency`.
 * Accepts `.` or `,` as the decimal separator and at most as many decimals as the currency has
 * (EUR 2, JPY 0). The result is between `MIN_AMOUNT_MINOR` and `MAX_AMOUNT_MINOR`.
 */
export function parseAmount(
  input: string,
  currency: string,
): ParseResult<"amountMinor", AmountError> {
  const decimal = splitDecimal(input);
  if (!decimal) return { ok: false, error: "invalid" };
  const digits = minorDigits(currency);
  if (decimal.fraction.length > digits) return { ok: false, error: "too_many_decimals" };
  const amountMinor = scaled(decimal, digits);
  if (decimal.negative || amountMinor < MIN_AMOUNT_MINOR) {
    return { ok: false, error: "not_positive" };
  }
  if (amountMinor > MAX_AMOUNT_MINOR) return { ok: false, error: "too_large" };
  return { ok: true, amountMinor };
}

export type PercentError = "invalid" | "too_many_decimals" | "out_of_range";

/**
 * Parses a percentage ("33.33", "50", "12,5") into basis points (hundredths of a percent): "33.33"
 * is 3333. At most two decimals; the value must be above 0 and at most 100.
 */
export function parsePercent(input: string): ParseResult<"basisPoints", PercentError> {
  const decimal = splitDecimal(input);
  if (!decimal) return { ok: false, error: "invalid" };
  if (decimal.fraction.length > 2) return { ok: false, error: "too_many_decimals" };
  const basisPoints = scaled(decimal, 2);
  if (decimal.negative || basisPoints < 1 || basisPoints > FULL_PERCENT_BASIS_POINTS) {
    return { ok: false, error: "out_of_range" };
  }
  return { ok: true, basisPoints };
}
