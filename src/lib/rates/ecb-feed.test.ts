import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { ECB_CURRENCIES } from "./ecb-currencies";
import { ECB_FEED_ERROR, parseEcbXml } from "./ecb-feed";

// The 90-day ECB feed of 2026-12-18, trimmed to its newest 15 days.
const xml = readFileSync(new URL("./fixtures/eurofxref-hist-sample.xml", import.meta.url), "utf8");

const head =
  '<?xml version="1.0" encoding="UTF-8"?><gesmes:Envelope xmlns:gesmes="http://www.gesmes.org/xml/2002-08-01" xmlns="http://www.ecb.int/vocabulary/2002-08-01/eurofxref"><gesmes:subject>Reference rates</gesmes:subject><Cube>';
const tail = "</Cube></gesmes:Envelope>";
const feed = (cubes: string) => `${head}${cubes}${tail}`;

describe("parseEcbXml", () => {
  const days = parseEcbXml(xml);

  it("reads every day of the recorded feed, oldest first", () => {
    expect(days.map((day) => day.date)).toEqual([
      "2026-11-30",
      "2026-12-01",
      "2026-12-02",
      "2026-12-03",
      "2026-12-04",
      "2026-12-07",
      "2026-12-08",
      "2026-12-09",
      "2026-12-10",
      "2026-12-11",
      "2026-12-14",
      "2026-12-15",
      "2026-12-16",
      "2026-12-17",
      "2026-12-18",
    ]);
  });

  it("keeps the rates as the decimal strings of the feed", () => {
    const newest = days.at(-1);
    expect(newest?.rates.USD).toBe("1.0704");
    expect(newest?.rates.JPY).toBe("172.87");
    expect(newest?.rates.IDR).toBe("19717.36");
    expect(newest?.rates.NOK).toBe("10.7");
    expect(days[5]?.rates.ISK).toBe("137");
  });

  it("finds exactly the currencies of ECB_CURRENCIES (without EUR) on every day", () => {
    const feedCodes = ECB_CURRENCIES.filter((code) => code !== "EUR");
    for (const day of days) {
      expect(Object.keys(day.rates).sort()).toEqual(feedCodes);
    }
  });

  it("reads the daily file shape (one day) too", () => {
    const daily = feed(
      '<Cube time="2026-12-18"><Cube currency="USD" rate="1.0704"/><Cube currency="CHF" rate="0.9293"/></Cube>',
    );
    expect(parseEcbXml(daily)).toEqual([
      { date: "2026-12-18", rates: { USD: "1.0704", CHF: "0.9293" } },
    ]);
  });

  it("throws one fixed error for malformed input", () => {
    const broken = [
      "",
      "not xml at all",
      "<html><body>Service unavailable</body></html>",
      feed(""),
      feed('<Cube time="2026-12-18"></Cube>'),
      feed('<Cube currency="USD" rate="1.0704"/>'),
      feed('<Cube time="2026-13-01"><Cube currency="USD" rate="1.0704"/></Cube>'),
      feed('<Cube time="2026-02-30"><Cube currency="USD" rate="1.0704"/></Cube>'),
      feed('<Cube time="18.12.2026"><Cube currency="USD" rate="1.0704"/></Cube>'),
      feed('<Cube time="2026-12-18"><Cube currency="usd" rate="1.0704"/></Cube>'),
      feed('<Cube time="2026-12-18"><Cube currency="USD" rate="1,0704"/></Cube>'),
      feed('<Cube time="2026-12-18"><Cube currency="USD" rate="0"/></Cube>'),
      feed('<Cube time="2026-12-18"><Cube currency="USD" rate="-1"/></Cube>'),
      feed('<Cube time="2026-12-18"><Cube currency="USD"/></Cube>'),
      feed('<Cube time="2026-12-18"><Cube currency="EUR" rate="1"/></Cube>'),
      feed(
        '<Cube time="2026-12-18"><Cube currency="USD" rate="1.07"/><Cube currency="USD" rate="1.08"/></Cube>',
      ),
      feed(
        '<Cube time="2026-12-18"><Cube currency="USD" rate="1.07"/></Cube><Cube time="2026-12-18"><Cube currency="USD" rate="1.08"/></Cube>',
      ),
      feed(
        '<Cube time="2026-12-18"><Cube time="2026-12-17"><Cube currency="USD" rate="1"/></Cube>',
      ),
      xml.slice(0, xml.length - 40),
    ];
    for (const input of broken) {
      expect(() => parseEcbXml(input), input.slice(-120)).toThrow(ECB_FEED_ERROR);
    }
  });
});
