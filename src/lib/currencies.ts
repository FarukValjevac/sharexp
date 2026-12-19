/** ISO 4217 currency codes known to the runtime, sorted. No hand-kept list. */
export const CURRENCY_CODES: readonly string[] = Object.freeze(
  [...Intl.supportedValuesOf("currency")].sort(),
);

export const DEFAULT_CURRENCY = "EUR";

const codes = new Set(CURRENCY_CODES);

export function isCurrencyCode(value: unknown): value is string {
  return typeof value === "string" && codes.has(value);
}

export type CurrencyOption = { code: string; label: string };

const currencyNames = (locale: string) =>
  new Intl.DisplayNames([locale], { type: "currency", fallback: "code" });

function label(names: Intl.DisplayNames, code: string): string {
  const name = names.of(code);
  return name && name !== code ? `${code} – ${name}` : code;
}

/** "EUR – Euro" in `locale`, or just the code when the runtime has no name for it. */
export function currencyLabel(code: string, locale: string): string {
  return label(currencyNames(locale), code);
}

/** Options for a currency picker in `locale`, sorted by code. */
export function currencyOptions(locale: string): CurrencyOption[] {
  const names = currencyNames(locale);
  return CURRENCY_CODES.map((code) => ({ code, label: label(names, code) }));
}
