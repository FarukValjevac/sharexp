/**
 * The currencies an expense can be converted from or to: every code in the ECB euro foreign exchange
 * reference rates, plus EUR itself. Sorted by code. BGN is not in the list: the ECB stopped
 * publishing it when Bulgaria adopted the euro on 1 January 2026.
 */
export const ECB_CURRENCIES: readonly string[] = Object.freeze([
  "AUD",
  "BRL",
  "CAD",
  "CHF",
  "CNY",
  "CZK",
  "DKK",
  "EUR",
  "GBP",
  "HKD",
  "HUF",
  "IDR",
  "ILS",
  "INR",
  "ISK",
  "JPY",
  "KRW",
  "MXN",
  "MYR",
  "NOK",
  "NZD",
  "PHP",
  "PLN",
  "RON",
  "SEK",
  "SGD",
  "THB",
  "TRY",
  "USD",
  "ZAR",
]);

const ecbCodes = new Set(ECB_CURRENCIES);

/**
 * The currencies an expense of a group can be entered in: `ECB_CURRENCIES` plus the group's home
 * currency when the ECB does not publish it, sorted by code.
 */
export function expenseCurrencies(home: string): string[] {
  return ecbCodes.has(home) ? [...ECB_CURRENCIES] : [...ECB_CURRENCIES, home].sort();
}

/** True for EUR and every currency the ECB publishes a reference rate for. */
export function isEcbCurrency(code: unknown): code is string {
  return typeof code === "string" && ecbCodes.has(code);
}
