import { isIsoDate, type EcbDay } from "./ecb-feed";

/**
 * The rates that apply on `date` (YYYY-MM-DD): the latest day on or before it. The ECB publishes no
 * rates on weekends and TARGET holidays, nor for today before about 16:00 CET, so those dates use the
 * last earlier rate. The returned day carries its own `date`, which may differ from `date`.
 * Null when every day is later (or there are none). `days` may come in any order.
 */
export function rateOnOrBefore(days: readonly EcbDay[], date: string): EcbDay | null {
  if (!isIsoDate(date)) throw new RangeError("Date must be YYYY-MM-DD");
  let best: EcbDay | null = null;
  for (const day of days) {
    if (day.date <= date && (best === null || day.date > best.date)) best = day;
  }
  return best;
}

/** Units of `currency` per 1 EUR on `day`: "1" for EUR, null when the ECB published none. */
export function perEur(day: EcbDay, currency: string): string | null {
  if (currency === "EUR") return "1";
  return Object.hasOwn(day.rates, currency) ? (day.rates[currency] ?? null) : null;
}
