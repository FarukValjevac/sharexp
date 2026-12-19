// When the rate cache (`exchange_rates`) answers a lookup and when it must be filled from the ECB
// first. Pure: `queries.ts` reads the cache and the clock and passes them in.
import type { RatesUsed } from "@/lib/expenses/conversion";
import { isIsoDate } from "./ecb-feed";

/** The ECB files: the last 90 days, or every day since 1999. */
export type EcbFeed = "90d" | "full";

/** A fetch is tried at most once per feed in this many milliseconds (per process). */
export const FETCH_INTERVAL_MS = 10 * 60 * 1000;

/**
 * The 90-day file is used for a start date at most this many days before today. It covers about
 * 90 calendar days; the margin leaves room for the last earlier rate before the start date.
 */
export const RECENT_FEED_DAYS = 80;

const DAY_MS = 24 * 60 * 60 * 1000;

/** `YYYY-MM-DD` of a moment in UTC. */
export function isoDay(moment: Date): string {
  return moment.toISOString().slice(0, 10);
}

/** `date` (YYYY-MM-DD) moved by `days` calendar days. */
function addDays(date: string, days: number): string {
  return isoDay(new Date(Date.parse(`${date}T00:00:00Z`) + days * DAY_MS));
}

/** Which ECB file holds every day from `since` (and the day before it) up to today. */
export function feedFor(since: string | undefined, today: string): EcbFeed {
  if (since === undefined) return "90d";
  return since >= addDays(today, -RECENT_FEED_DAYS) ? "90d" : "full";
}

/** What the cache holds for one lookup. */
export type CachedRates = {
  /** The latest cached day on or before the date, with the two rates on it (null when missing). */
  day: { rateDate: string; fromPerEur: string | null; toPerEur: string | null } | null;
  /** The newest cached day overall, null for an empty cache. */
  newest: string | null;
};

/** The rates the cache answers with: both sides on the latest cached day on or before the date. */
export function cachedRate(cached: CachedRates): RatesUsed | null {
  const { day } = cached;
  if (!day || day.fromPerEur === null || day.toPerEur === null) return null;
  return { rateDate: day.rateDate, fromPerEur: day.fromPerEur, toPerEur: day.toPerEur };
}

/** Whether the cache answers `date` as it stands: both rates cached and the cache reaches the date. */
export function answersFresh(cached: CachedRates, date: string): boolean {
  return cachedRate(cached) !== null && cached.newest !== null && cached.newest >= date;
}

export type LookupInput = {
  /** The expense date, `YYYY-MM-DD`. */
  date: string;
  cached: CachedRates;
  /** When a fetch of each feed was last tried in this process (epoch ms). */
  lastTried: Partial<Record<EcbFeed, number>>;
  now: Date;
};

export type LookupDecision =
  | { action: "use"; rates: RatesUsed }
  | { action: "fetch"; since: string; feed: EcbFeed }
  | { action: "unavailable" };

/**
 * Decides a lookup. The cache is complete from its oldest to its newest day: every fetch stores the
 * whole file it downloaded, and the file is chosen so it reaches back to `fetchSince` (no gap to the
 * cached days). So the latest cached day on or before the date is the day the ECB rule picks, as
 * long as the cache reaches the date, and one fetch covers every earlier date its file holds (e.g.
 * last week's expense right after today's). A fetch is needed when a side is missing on that day or
 * the newest cached day is older than the date; it is tried at most once per feed in
 * `FETCH_INTERVAL_MS`. Without a fetch the cache answers if it can (the last earlier rate, e.g.
 * today before the ECB publishes), else the rate is unavailable.
 */
export function decideLookup({ date, cached, lastTried, now }: LookupInput): LookupDecision {
  if (!isIsoDate(date)) throw new RangeError("Date must be YYYY-MM-DD");
  const rates = cachedRate(cached);
  if (rates && answersFresh(cached, date)) return { action: "use", rates };

  const since = fetchSince(date, cached.newest);
  const feed = feedFor(since, isoDay(now));
  const tried = lastTried[feed];
  if (tried === undefined || now.getTime() - tried >= FETCH_INTERVAL_MS) {
    return { action: "fetch", since, feed };
  }
  return rates ? { action: "use", rates } : { action: "unavailable" };
}

/**
 * The first day the fetched file must hold so the cache stays complete: the date, or the newest
 * cached day when that is earlier (so no gap opens between the cache and the fetched days).
 */
export function fetchSince(date: string, newest: string | null): string {
  return newest !== null && newest < date ? newest : date;
}
