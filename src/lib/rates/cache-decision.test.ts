import { describe, expect, it } from "vitest";
import {
  answersFresh,
  type CachedRates,
  cachedRate,
  decideLookup,
  FETCH_INTERVAL_MS,
  feedFor,
  fetchSince,
  type LookupInput,
} from "./cache-decision";

const NOW = new Date("2026-12-19T12:00:00Z");

const cachedDay = (
  rateDate: string,
  fromPerEur: string | null = "1.0815",
  toPerEur: string | null = "1",
  newest = "2026-12-18",
): CachedRates => ({ day: { rateDate, fromPerEur, toPerEur }, newest });

const lookup = (overrides: Partial<LookupInput> = {}): LookupInput => ({
  date: "2026-12-18",
  cached: cachedDay("2026-12-18"),
  lastTried: {},
  now: NOW,
  ...overrides,
});

describe("feedFor", () => {
  it("uses the 90-day file without a start date and for recent ones", () => {
    expect(feedFor(undefined, "2026-12-19")).toBe("90d");
    expect(feedFor("2026-12-19", "2026-12-19")).toBe("90d");
    expect(feedFor("2026-09-30", "2026-12-19")).toBe("90d");
  });

  it("uses the full history for a start date more than 80 days back", () => {
    expect(feedFor("2026-09-29", "2026-12-19")).toBe("full");
    expect(feedFor("2020-03-10", "2026-12-19")).toBe("full");
  });
});

describe("cachedRate", () => {
  it("answers with both rates of the cached day", () => {
    expect(cachedRate(cachedDay("2026-12-11"))).toEqual({
      rateDate: "2026-12-11",
      fromPerEur: "1.0815",
      toPerEur: "1",
    });
  });

  it("answers nothing when a side is missing or no day is cached", () => {
    expect(cachedRate(cachedDay("2026-12-11", null))).toBeNull();
    expect(cachedRate(cachedDay("2026-12-11", "1.0815", null))).toBeNull();
    expect(cachedRate({ day: null, newest: null })).toBeNull();
  });
});

describe("answersFresh", () => {
  it("is true when both rates are cached and the cache reaches the date", () => {
    expect(answersFresh(cachedDay("2026-12-18"), "2026-12-18")).toBe(true);
    expect(answersFresh(cachedDay("2026-12-11"), "2026-12-13")).toBe(true);
  });

  it("is false when a side is missing or the cache ends before the date", () => {
    expect(answersFresh(cachedDay("2026-12-18", null), "2026-12-18")).toBe(false);
    expect(answersFresh(cachedDay("2026-12-18"), "2026-12-19")).toBe(false);
    expect(answersFresh({ day: null, newest: null }, "2026-12-18")).toBe(false);
  });
});

describe("decideLookup", () => {
  it("uses the cache when it reaches the date and has both sides", () => {
    expect(decideLookup(lookup())).toEqual({
      action: "use",
      rates: { rateDate: "2026-12-18", fromPerEur: "1.0815", toPerEur: "1" },
    });
  });

  it("uses the last earlier cached day for a weekend inside the cache", () => {
    const decision = decideLookup(lookup({ date: "2026-12-13", cached: cachedDay("2026-12-11") }));
    expect(decision).toEqual({
      action: "use",
      rates: { rateDate: "2026-12-11", fromPerEur: "1.0815", toPerEur: "1" },
    });
  });

  it("fetches the 90-day file from the date when the cache is empty", () => {
    expect(decideLookup(lookup({ cached: { day: null, newest: null } }))).toEqual({
      action: "fetch",
      since: "2026-12-18",
      feed: "90d",
    });
  });

  it("fetches the full history for an old date before the cache", () => {
    const cached = { day: null, newest: "2026-12-18" };
    expect(decideLookup(lookup({ date: "2020-03-10", cached }))).toEqual({
      action: "fetch",
      since: "2020-03-10",
      feed: "full",
    });
  });

  it("fetches from the newest cached day when the cache does not reach the date", () => {
    const decision = decideLookup(
      lookup({ date: "2026-12-19", cached: cachedDay("2026-12-11", "1.07", "1", "2026-12-11") }),
    );
    expect(decision).toEqual({ action: "fetch", since: "2026-12-11", feed: "90d" });
  });

  it("fetches the full history to close a gap of more than 80 days", () => {
    const cached = cachedDay("2026-06-01", "1.1", "1", "2026-06-01");
    expect(decideLookup(lookup({ cached }))).toEqual({
      action: "fetch",
      since: "2026-06-01",
      feed: "full",
    });
  });

  it("fetches when a side is missing on the cached day", () => {
    expect(decideLookup(lookup({ cached: cachedDay("2026-12-18", null) }))).toEqual({
      action: "fetch",
      since: "2026-12-18",
      feed: "90d",
    });
  });

  it("does not fetch the same feed again within 10 minutes", () => {
    const lastTried = { "90d": NOW.getTime() - FETCH_INTERVAL_MS + 1 };
    const stale = cachedDay("2026-12-18", "1.0815", "1", "2026-12-18");
    expect(decideLookup(lookup({ date: "2026-12-19", cached: stale, lastTried }))).toEqual({
      action: "use",
      rates: { rateDate: "2026-12-18", fromPerEur: "1.0815", toPerEur: "1" },
    });
    expect(decideLookup(lookup({ cached: { day: null, newest: null }, lastTried }))).toEqual({
      action: "unavailable",
    });
  });

  it("fetches again once 10 minutes have passed", () => {
    const lastTried = { "90d": NOW.getTime() - FETCH_INTERVAL_MS };
    expect(decideLookup(lookup({ cached: { day: null, newest: null }, lastTried }))).toEqual({
      action: "fetch",
      since: "2026-12-18",
      feed: "90d",
    });
  });

  it("does not fetch again within 10 minutes for an earlier date", () => {
    // The fetch for today's expense stored the whole 90-day file; when it failed, last weekend's
    // expense must not trigger a second download.
    const lastTried = { "90d": NOW.getTime() };
    const cached = { day: null, newest: "2026-12-18" };
    expect(decideLookup(lookup({ date: "2026-12-12", cached, lastTried }))).toEqual({
      action: "unavailable",
    });
  });

  it("does not fetch the full history again within 10 minutes for an earlier old date", () => {
    // Old expenses entered newest first: the first full download already held every older day.
    const lastTried = { full: NOW.getTime() - FETCH_INTERVAL_MS + 1 };
    const cached = { day: null, newest: "2026-12-18" };
    expect(decideLookup(lookup({ date: "2019-05-02", cached, lastTried }))).toEqual({
      action: "unavailable",
    });
    const partial = cachedDay("2019-05-02", null, "1");
    expect(decideLookup(lookup({ date: "2019-05-02", cached: partial, lastTried }))).toEqual({
      action: "unavailable",
    });
  });

  it("throttles each feed on its own", () => {
    const lastTried = { "90d": NOW.getTime() };
    const cached = { day: null, newest: "2026-12-18" };
    expect(decideLookup(lookup({ date: "2020-03-10", cached, lastTried }))).toEqual({
      action: "fetch",
      since: "2020-03-10",
      feed: "full",
    });
  });

  it("says unavailable when throttled and no side is cached", () => {
    const lastTried = { "90d": NOW.getTime() };
    expect(decideLookup(lookup({ cached: cachedDay("2026-12-18", null), lastTried }))).toEqual({
      action: "unavailable",
    });
  });

  it("refuses a malformed date", () => {
    expect(() => decideLookup(lookup({ date: "2026-12-32" }))).toThrow(RangeError);
  });
});

describe("fetchSince", () => {
  it("starts at the date unless the cache ends before it", () => {
    expect(fetchSince("2026-12-18", null)).toBe("2026-12-18");
    expect(fetchSince("2026-12-10", "2026-12-18")).toBe("2026-12-10");
    expect(fetchSince("2026-12-18", "2026-12-18")).toBe("2026-12-18");
    expect(fetchSince("2026-12-19", "2026-12-11")).toBe("2026-12-11");
  });
});
