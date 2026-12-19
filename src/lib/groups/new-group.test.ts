import { describe, expect, it } from "vitest";
import { parseNewGroup } from "./new-group";

describe("parseNewGroup", () => {
  it("trims the name and keeps a listed currency", () => {
    expect(parseNewGroup({ name: "  Trip to Rome ", currency: "EUR" })).toEqual({
      ok: true,
      data: { name: "Trip to Rome", currency: "EUR" },
    });
  });

  it("accepts names of 1 and 80 characters, counting code points", () => {
    expect(parseNewGroup({ name: "A", currency: "USD" }).ok).toBe(true);
    expect(parseNewGroup({ name: "a".repeat(80), currency: "USD" }).ok).toBe(true);
    expect(parseNewGroup({ name: "😀".repeat(80), currency: "USD" }).ok).toBe(true);
  });

  it("rejects an empty or blank name", () => {
    for (const name of ["", "   ", undefined, null, 42]) {
      expect(parseNewGroup({ name, currency: "EUR" })).toEqual({
        ok: false,
        errors: { name: "required" },
      });
    }
  });

  it("rejects a name over 80 characters", () => {
    expect(parseNewGroup({ name: "a".repeat(81), currency: "EUR" })).toEqual({
      ok: false,
      errors: { name: "tooLong" },
    });
  });

  it("rejects a name with control characters, including NUL", () => {
    for (const name of [
      "Fl\u0000at",
      "Flat\u0000",
      "Trip\nRome",
      "Trip\tRome",
      "Flat\u001f",
      "Flat\u007f",
    ]) {
      expect(parseNewGroup({ name, currency: "EUR" }), JSON.stringify(name)).toEqual({
        ok: false,
        errors: { name: "controlCharacters" },
      });
    }
  });

  it("still trims surrounding whitespace before looking for control characters", () => {
    expect(parseNewGroup({ name: "\n Flat \t", currency: "EUR" })).toEqual({
      ok: true,
      data: { name: "Flat", currency: "EUR" },
    });
  });

  it("rejects a currency that is not in the ISO 4217 list", () => {
    for (const currency of ["XYZ", "eur", "", undefined, ["EUR"]]) {
      expect(parseNewGroup({ name: "Flat", currency })).toEqual({
        ok: false,
        errors: { currency: "invalid" },
      });
    }
  });

  it("reports both fields at once", () => {
    expect(parseNewGroup({ name: "", currency: "nope" })).toEqual({
      ok: false,
      errors: { name: "required", currency: "invalid" },
    });
  });
});
