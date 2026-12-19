import { minorDigits } from "@/lib/money";

/**
 * Converting money between currencies with ECB reference rates. Rates are decimal strings as the ECB
 * publishes them ("1.0704" USD per EUR; EUR itself is "1") and every step runs on `BigInt` integers:
 * no floating-point number ever holds an amount or a rate.
 */

// Digits, optionally a dot and more digits. No sign, no exponent, no thousands separator.
const RATE = /^(\d+)(?:\.(\d+))?$/;

/** True for a positive decimal string such as "1.0704" or "137". */
export function isRate(text: string): boolean {
  const match = RATE.exec(text);
  return match !== null && /[1-9]/.test(text);
}

/** "1.0704" as 10704n over 10^4. Throws a `RangeError` for anything but a positive decimal. */
function scaledRate(text: string): { digits: bigint; scale: number } {
  const match = RATE.exec(text);
  if (!match || !isRate(text)) throw new RangeError("Invalid exchange rate");
  const fraction = match[2] ?? "";
  return { digits: BigInt(`${match[1]}${fraction}`), scale: fraction.length };
}

const pow10 = (exponent: number) => 10n ** BigInt(exponent);

export type ConvertInput = {
  /** Integer amount in minor units of `from`. */
  amountMinor: number;
  from: string;
  to: string;
  /** Units of `from` per 1 EUR ("1" for EUR). */
  fromPerEur: string;
  /** Units of `to` per 1 EUR ("1" for EUR). */
  toPerEur: string;
};

/**
 * Converts `amountMinor` of `from` into minor units of `to` through EUR:
 * `amount × toPerEur / fromPerEur × 10^(minorDigits(to) − minorDigits(from))`, rounded once at the
 * end, half away from zero (2.5 → 3, −2.5 → −3). The same currency comes back unchanged.
 * Throws a `RangeError` for a non-integer amount, a rate that is not a positive decimal, or a result
 * beyond `Number.MAX_SAFE_INTEGER`.
 */
export function convertMinor({
  amountMinor,
  from,
  to,
  fromPerEur,
  toPerEur,
}: ConvertInput): number {
  if (!Number.isSafeInteger(amountMinor)) throw new RangeError("Amount must be an integer");
  const fromRate = scaledRate(fromPerEur);
  const toRate = scaledRate(toPerEur);
  if (from === to) return amountMinor;

  // amount × (toDigits / 10^toScale) / (fromDigits / 10^fromScale) × 10^shift, as one fraction.
  let numerator = BigInt(amountMinor) * toRate.digits * pow10(fromRate.scale);
  let denominator = fromRate.digits * pow10(toRate.scale);
  const shift = minorDigits(to) - minorDigits(from);
  if (shift >= 0) numerator *= pow10(shift);
  else denominator *= pow10(-shift);

  const negative = numerator < 0n;
  const magnitude = negative ? -numerator : numerator;
  let quotient = magnitude / denominator;
  if ((magnitude % denominator) * 2n >= denominator) quotient += 1n;

  const result = Number(negative ? -quotient : quotient);
  if (!Number.isSafeInteger(result)) throw new RangeError("Converted amount out of range");
  return result;
}
