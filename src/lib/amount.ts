import { minorDigits, minorToDecimal } from "@/lib/money";

/** Which colour an amount gets: positive (owed, in credit), negative (owes) or neutral (zero). */
export type AmountTone = "positive" | "negative" | "neutral";

export function amountTone(amountMinor: number): AmountTone {
  return amountMinor > 0 ? "positive" : amountMinor < 0 ? "negative" : "neutral";
}

/**
 * Money with its sign in `locale` ("+€42.50", "-36,60 €", zero without a sign), so the direction is
 * readable without the colour. Like `formatMoney`, the amount goes to `Intl` as an exact decimal string.
 */
export function formatSignedMoney(amountMinor: number, currency: string, locale: string): string {
  const decimal = minorToDecimal(amountMinor, minorDigits(currency));
  return new Intl.NumberFormat(locale, {
    style: "currency",
    currency,
    signDisplay: "exceptZero",
  }).format(decimal as Intl.StringNumericLiteral);
}
