import "server-only";

import { readFile } from "node:fs/promises";
import { feedFor, isoDay, type EcbFeed } from "./cache-decision";
import { type EcbDay, parseEcbXml } from "./ecb-feed";

/** Where ECB reference rates come from. `since` (YYYY-MM-DD) is the first day the caller needs. */
export interface RateSource {
  fetchDays(since?: string): Promise<EcbDay[]>;
}

export const ECB_FEED_URLS: Record<EcbFeed, string> = {
  "90d": "https://www.ecb.europa.eu/stats/eurofxref/eurofxref-hist-90d.xml",
  full: "https://www.ecb.europa.eu/stats/eurofxref/eurofxref-hist.xml",
};

/** Upper bound for one download of an ECB file, so a slow host cannot hold a form submit open. */
export const ECB_FETCH_TIMEOUT_MS = 10_000;

/** The one message a failed download throws (the cause is kept for logs, never shown). */
export const ECB_FETCH_ERROR = "Could not fetch ECB rates";

type Fetch = (url: string, init: { signal: AbortSignal }) => Promise<Response>;

/**
 * Reads the ECB files over HTTPS: the 90-day file, or the full history when `since` is older than
 * the 90-day file covers (`feedFor`). Throws `ECB_FETCH_ERROR` on a network error, a timeout or a
 * status other than 200, and `parseEcbXml`'s error for a body that is not the feed.
 */
export function httpRateSource(
  fetchImpl: Fetch = (url, init) => fetch(url, init),
  now: () => Date = () => new Date(),
): RateSource {
  return {
    async fetchDays(since) {
      const url = ECB_FEED_URLS[feedFor(since, isoDay(now()))];
      let body: string;
      try {
        const response = await fetchImpl(url, {
          signal: AbortSignal.timeout(ECB_FETCH_TIMEOUT_MS),
        });
        if (response.status !== 200) throw new Error(`HTTP ${response.status}`);
        body = await response.text();
      } catch (cause) {
        throw new Error(ECB_FETCH_ERROR, { cause });
      }
      return parseEcbXml(body);
    },
  };
}

/** Reads an ECB XML file from disk (every day in it, whatever `since`); for tests and offline use. */
export function fileRateSource(path: string): RateSource {
  return {
    async fetchDays() {
      return parseEcbXml(await readFile(path, "utf8"));
    },
  };
}

type Env = Record<string, string | undefined>;

/** The file named by `ECB_RATES_FILE` when set (empty counts as unset), otherwise the ECB over HTTPS. */
export function rateSourceFromEnv(env: Env = process.env): RateSource {
  const file = env.ECB_RATES_FILE?.trim();
  return file ? fileRateSource(file) : httpRateSource();
}
