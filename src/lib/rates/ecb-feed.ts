import { isRate } from "./convert";

/** One day of ECB reference rates: units of each currency per 1 EUR, as the decimal strings published. */
export type EcbDay = { date: string; rates: Record<string, string> };

/** The one message `parseEcbXml` throws, whatever is wrong with the input. */
export const ECB_FEED_ERROR = "Malformed ECB rates feed";

const ISO_DATE = /^(\d{4})-(\d{2})-(\d{2})$/;

/** True for a real calendar date written YYYY-MM-DD ("2026-02-30" is not one). */
export function isIsoDate(text: string): boolean {
  const match = ISO_DATE.exec(text);
  if (!match) return false;
  const [year, month, day] = [Number(match[1]), Number(match[2]), Number(match[3])];
  const date = new Date(Date.UTC(year, month - 1, day));
  return (
    date.getUTCFullYear() === year && date.getUTCMonth() === month - 1 && date.getUTCDate() === day
  );
}

const CURRENCY = /^[A-Z]{3}$/;
const CUBE_TAG = /<(\/?)Cube\b([^>]*?)(\/?)>/g;
const ATTRIBUTE = /([A-Za-z]+)="([^"]*)"/g;

function fail(): never {
  throw new Error(ECB_FEED_ERROR);
}

function attributes(text: string): Map<string, string> {
  const found = new Map<string, string>();
  for (const [, name, value] of text.matchAll(ATTRIBUTE)) {
    if (name === undefined || value === undefined || found.has(name)) fail();
    found.set(name, value);
  }
  return found;
}

/**
 * Reads the ECB `eurofxref` XML (the daily, 90-day and full-history files share one shape: an
 * envelope, an outer `Cube`, one `Cube time="YYYY-MM-DD"` per day holding
 * `Cube currency="USD" rate="1.0704"` entries) into days, oldest first. Rates stay decimal strings.
 * Anything else (a cut-off file, an error page, a bad date, rate or code, a repeated day or currency,
 * a day without rates) throws `Error(ECB_FEED_ERROR)`.
 */
export function parseEcbXml(xml: string): EcbDay[] {
  const text = xml.trim();
  if (!text.includes("<gesmes:Envelope") || !text.endsWith("</gesmes:Envelope>")) fail();

  const days = new Map<string, Record<string, string>>();
  const open: ("outer" | "day")[] = [];
  let day: { date: string; rates: Record<string, string> } | null = null;
  let outerSeen = false;

  for (const [, closing, attributeText = "", selfClosing] of text.matchAll(CUBE_TAG)) {
    if (closing) {
      if (attributeText.trim() !== "" || selfClosing) fail();
      const kind = open.pop() ?? fail();
      if (kind === "day") {
        if (!day || Object.keys(day.rates).length === 0) fail();
        days.set(day.date, day.rates);
        day = null;
      }
      continue;
    }

    const attrs = attributes(attributeText);
    const time = attrs.get("time");
    const currency = attrs.get("currency");
    if (time !== undefined) {
      if (attrs.size !== 1 || selfClosing || open.length !== 1 || open[0] !== "outer") fail();
      if (!isIsoDate(time) || days.has(time)) fail();
      day = { date: time, rates: {} };
      open.push("day");
    } else if (currency !== undefined) {
      const rate = attrs.get("rate");
      if (attrs.size !== 2 || rate === undefined || !selfClosing || !day) fail();
      if (!CURRENCY.test(currency) || currency === "EUR" || !isRate(rate)) fail();
      if (Object.hasOwn(day.rates, currency)) fail();
      day.rates[currency] = rate;
    } else {
      if (attrs.size !== 0 || selfClosing || outerSeen || open.length !== 0) fail();
      outerSeen = true;
      open.push("outer");
    }
  }

  if (!outerSeen || open.length !== 0 || days.size === 0) fail();
  return [...days]
    .map(([date, rates]) => ({ date, rates }))
    .sort((a, b) => (a.date < b.date ? -1 : 1));
}
