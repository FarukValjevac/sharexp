import "server-only";

import { and, desc, eq, inArray, lte } from "drizzle-orm";
import { db } from "@/db/client";
import { exchangeRates } from "@/db/schema";
import type { RatesUsed } from "@/lib/expenses/conversion";
import {
  answersFresh,
  type CachedRates,
  cachedRate,
  decideLookup,
  type EcbFeed,
} from "./cache-decision";
import { type EcbDay, isIsoDate } from "./ecb-feed";
import { type RateSource, rateSourceFromEnv } from "./source";

export type RateLookup = ({ ok: true } & RatesUsed) | { ok: false; reason: "unavailable" };

const CURRENCY = /^[A-Z]{3}$/;
/** Rows per insert statement (3 parameters each, well below Postgres' 65535). */
const INSERT_CHUNK = 5000;

// Per process: when each feed was last fetched, and the fetches still running.
const lastTried: Partial<Record<EcbFeed, number>> = {};
const running = new Set<Promise<void>>();
let source: RateSource | undefined;

async function readCache(from: string, to: string, date: string): Promise<CachedRates> {
  // Both read the end of the primary key index (rate_date first) instead of scanning the table.
  const [[latest], [onOrBefore]] = await Promise.all([
    db
      .select({ rateDate: exchangeRates.rateDate })
      .from(exchangeRates)
      .orderBy(desc(exchangeRates.rateDate))
      .limit(1),
    db
      .select({ rateDate: exchangeRates.rateDate })
      .from(exchangeRates)
      .where(lte(exchangeRates.rateDate, date))
      .orderBy(desc(exchangeRates.rateDate))
      .limit(1),
  ]);
  const newest = latest?.rateDate ?? null;
  const rateDate = onOrBefore?.rateDate ?? null;
  if (rateDate === null) return { day: null, newest };

  const codes = [from, to].filter((code) => code !== "EUR");
  const rows =
    codes.length === 0
      ? []
      : await db
          .select({ currency: exchangeRates.currency, perEur: exchangeRates.perEur })
          .from(exchangeRates)
          .where(and(eq(exchangeRates.rateDate, rateDate), inArray(exchangeRates.currency, codes)));
  const perEur = (code: string) =>
    code === "EUR" ? "1" : (rows.find((row) => row.currency === code)?.perEur ?? null);
  return { day: { rateDate, fromPerEur: perEur(from), toPerEur: perEur(to) }, newest };
}

/** Adds fetched days to the cache in one transaction, so a failure never leaves a gap. */
async function storeDays(days: readonly EcbDay[]): Promise<void> {
  const rows = [...days]
    .sort((a, b) => (a.date < b.date ? -1 : 1))
    .flatMap((day) =>
      Object.entries(day.rates).map(([currency, perEur]) => ({
        rateDate: day.date,
        currency,
        perEur,
      })),
    );
  if (rows.length === 0) return;
  await db.transaction(async (tx) => {
    for (let start = 0; start < rows.length; start += INSERT_CHUNK) {
      await tx
        .insert(exchangeRates)
        .values(rows.slice(start, start + INSERT_CHUNK))
        .onConflictDoNothing();
    }
  });
}

/**
 * Stores every day of the file that holds `since`: one download then covers all earlier dates in
 * it too, so a later lookup of an earlier date needs no second fetch.
 */
async function fill(since: string): Promise<void> {
  source ??= rateSourceFromEnv();
  try {
    await storeDays(await source.fetchDays(since));
  } catch (error) {
    // The cache answers if it can; the caller gets "unavailable" otherwise.
    console.error("Exchange rates: fetch failed", error);
  }
}

/**
 * The ECB rates to convert `from` into `to` on `date` (YYYY-MM-DD): both per EUR on the latest day
 * on or before the date (`rateDate` may be earlier: weekends, holidays, today before publication).
 * Reads the `exchange_rates` cache and fills it from the rate source (`ECB_RATES_FILE` or the ECB)
 * when it does not reach the date or lacks a side, at most once per feed every 10 minutes per
 * process (`decideLookup`). Fetch errors are logged; the cache is then used if it has a day on or
 * before the date, otherwise the result is `unavailable`. Same currency: rates "1" on the date,
 * without a lookup. Throws a `RangeError` for a malformed code or date (callers validate first).
 */
export async function findRate({
  from,
  to,
  date,
}: {
  from: string;
  to: string;
  date: string;
}): Promise<RateLookup> {
  if (!CURRENCY.test(from) || !CURRENCY.test(to) || !isIsoDate(date)) {
    throw new RangeError("Invalid rate lookup");
  }
  if (from === to) return { ok: true, rateDate: date, fromPerEur: "1", toPerEur: "1" };

  let now = new Date();
  let cached = await readCache(from, to, date);
  let decision = decideLookup({ date, cached, lastTried, now });
  // When the cache cannot answer fresh, a fetch another request started may bring the day: wait for
  // it and decide again on what it stored, instead of answering early from the cache as it was (or
  // refusing as throttled). A fresh answer never waits on a fetch.
  while (decision.action !== "fetch" && !answersFresh(cached, date) && running.size > 0) {
    await Promise.all(running);
    now = new Date();
    cached = await readCache(from, to, date);
    decision = decideLookup({ date, cached, lastTried, now });
  }
  if (decision.action === "use") return { ok: true, ...decision.rates };
  if (decision.action === "unavailable") return { ok: false, reason: "unavailable" };

  lastTried[decision.feed] = now.getTime();
  const fetching = fill(decision.since);
  running.add(fetching);
  try {
    await fetching;
  } finally {
    running.delete(fetching);
  }
  const rates = cachedRate(await readCache(from, to, date));
  return rates ? { ok: true, ...rates } : { ok: false, reason: "unavailable" };
}
