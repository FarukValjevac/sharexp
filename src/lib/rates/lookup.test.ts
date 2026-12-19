import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { parseEcbXml, type EcbDay } from "./ecb-feed";
import { perEur, rateOnOrBefore } from "./lookup";

const day = (date: string, usd: string): EcbDay => ({ date, rates: { USD: usd } });

// 2026-05-01 is a Friday and a TARGET holiday: no rates that day or over the weekend after it.
const aroundMayDay = [
  day("2026-05-04", "1.14"),
  day("2026-04-29", "1.12"),
  day("2026-04-30", "1.13"),
];

const fixture = parseEcbXml(
  readFileSync(new URL("./fixtures/eurofxref-hist-sample.xml", import.meta.url), "utf8"),
);

describe("rateOnOrBefore", () => {
  it("takes the day itself when it has rates", () => {
    expect(rateOnOrBefore(aroundMayDay, "2026-04-30")?.date).toBe("2026-04-30");
    expect(rateOnOrBefore(aroundMayDay, "2026-05-04")?.date).toBe("2026-05-04");
  });

  it("takes the last earlier day on a holiday and the weekend after it", () => {
    for (const date of ["2026-05-01", "2026-05-02", "2026-05-03"]) {
      expect(rateOnOrBefore(aroundMayDay, date)).toEqual(day("2026-04-30", "1.13"));
    }
  });

  it("takes Friday for a weekend in the recorded feed", () => {
    expect(rateOnOrBefore(fixture, "2026-12-12")?.date).toBe("2026-12-11");
    expect(rateOnOrBefore(fixture, "2026-12-13")?.date).toBe("2026-12-11");
  });

  it("takes the newest day for a date after it (today, before the rates are published)", () => {
    expect(rateOnOrBefore(fixture, "2026-12-19")?.date).toBe("2026-12-18");
  });

  it("finds nothing before the first day or in an empty list", () => {
    expect(rateOnOrBefore(aroundMayDay, "2026-04-28")).toBeNull();
    expect(rateOnOrBefore([], "2026-12-18")).toBeNull();
  });

  it("refuses a date that is not YYYY-MM-DD", () => {
    expect(() => rateOnOrBefore(aroundMayDay, "1.5.2026")).toThrow(RangeError);
  });
});

describe("perEur", () => {
  it("is 1 for EUR, the day's rate for a published currency and null otherwise", () => {
    const friday = rateOnOrBefore(fixture, "2026-12-18");
    if (!friday) throw new Error("fixture day missing");
    expect(perEur(friday, "EUR")).toBe("1");
    expect(perEur(friday, "USD")).toBe("1.0704");
    expect(perEur(friday, "KWD")).toBeNull();
  });
});
