import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { describe, expect, it, vi } from "vitest";
import { ECB_FEED_ERROR, parseEcbXml } from "./ecb-feed";

vi.mock("server-only", () => ({}));

const { ECB_FEED_URLS, ECB_FETCH_ERROR, fileRateSource, httpRateSource, rateSourceFromEnv } =
  await import("./source");

const FIXTURE = fileURLToPath(new URL("./fixtures/eurofxref-hist-sample.xml", import.meta.url));
const XML = readFileSync(FIXTURE, "utf8");
const NOW = () => new Date("2026-12-19T12:00:00Z");

// A stand-in for `fetch`: no test talks to the network.
type FetchArgs = [url: string, init: { signal: AbortSignal }];
const fakeFetch = (response: () => Promise<Response>) =>
  vi.fn<(...args: FetchArgs) => Promise<Response>>(() => response());

describe("fileRateSource", () => {
  it("reads every day of the file, whatever the start date", async () => {
    const days = await fileRateSource(FIXTURE).fetchDays("2026-12-18");
    expect(days).toEqual(parseEcbXml(XML));
  });

  it("fails for a missing file", async () => {
    await expect(fileRateSource("/nonexistent/rates.xml").fetchDays()).rejects.toThrow();
  });
});

describe("httpRateSource", () => {
  it("reads the 90-day file for a recent start date, with a timeout", async () => {
    const fetchImpl = fakeFetch(async () => new Response(XML));
    const days = await httpRateSource(fetchImpl, NOW).fetchDays("2026-12-01");
    expect(days).toEqual(parseEcbXml(XML));
    expect(fetchImpl).toHaveBeenCalledWith(ECB_FEED_URLS["90d"], {
      signal: expect.any(AbortSignal),
    });
  });

  it("reads the full history for an old start date", async () => {
    const fetchImpl = fakeFetch(async () => new Response(XML));
    await httpRateSource(fetchImpl, NOW).fetchDays("2020-03-10");
    expect(fetchImpl.mock.calls[0]?.[0]).toBe(ECB_FEED_URLS.full);
  });

  it("fails with a fixed message on a network error or a status other than 200", async () => {
    const down = fakeFetch(async () => {
      throw new TypeError("fetch failed");
    });
    await expect(httpRateSource(down, NOW).fetchDays()).rejects.toThrow(ECB_FETCH_ERROR);
    const missing = fakeFetch(async () => new Response("Not found", { status: 404 }));
    await expect(httpRateSource(missing, NOW).fetchDays()).rejects.toThrow(ECB_FETCH_ERROR);
  });

  it("fails like the parser for a body that is not the feed", async () => {
    const page = fakeFetch(async () => new Response("<html>Maintenance</html>"));
    await expect(httpRateSource(page, NOW).fetchDays()).rejects.toThrow(ECB_FEED_ERROR);
  });
});

describe("rateSourceFromEnv", () => {
  it("reads the file named by ECB_RATES_FILE", async () => {
    const days = await rateSourceFromEnv({ ECB_RATES_FILE: FIXTURE }).fetchDays();
    expect(days).toEqual(parseEcbXml(XML));
  });

  it("uses the ECB when ECB_RATES_FILE is unset or empty", async () => {
    const fetchStub = fakeFetch(async () => new Response(XML));
    vi.stubGlobal("fetch", fetchStub);
    try {
      await rateSourceFromEnv({}).fetchDays();
      await rateSourceFromEnv({ ECB_RATES_FILE: " " }).fetchDays();
      expect(fetchStub.mock.calls.map(([url]) => url)).toEqual([
        ECB_FEED_URLS["90d"],
        ECB_FEED_URLS["90d"],
      ]);
    } finally {
      vi.unstubAllGlobals();
    }
  });
});
