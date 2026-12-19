import { describe, expect, it } from "vitest";
import {
  containsPattern,
  currencyChoices,
  filterPeople,
  hasFilters,
  parseExpenseFilters,
} from "./filters";

const ALICE = "11111111-1111-4111-8111-111111111111";
const BOB = "22222222-2222-4222-8222-222222222222";
const STRANGER = "33333333-3333-4333-8333-333333333333";
const context = { people: [ALICE, BOB] };

describe("parseExpenseFilters", () => {
  it("reads every filter from the query", () => {
    const parsed = parseExpenseFilters(
      {
        q: "  Dinner ",
        payer: ALICE,
        participant: BOB,
        from: "2026-12-01",
        to: "2026-12-31",
        currency: "usd",
      },
      context,
    );
    expect(parsed.errors).toEqual({});
    expect(parsed.filters).toEqual({
      q: "Dinner",
      payer: ALICE,
      participant: BOB,
      from: "2026-12-01",
      to: "2026-12-31",
      currency: "USD",
    });
    expect(parsed.values).toEqual({
      q: "Dinner",
      payer: ALICE,
      participant: BOB,
      from: "2026-12-01",
      to: "2026-12-31",
      currency: "USD",
    });
  });

  it("treats a missing or empty query as no filter", () => {
    for (const params of [
      {},
      { q: "", payer: "", participant: " ", from: "", to: "", currency: "" },
    ]) {
      const parsed = parseExpenseFilters(params, context);
      expect(parsed.filters).toEqual({});
      expect(parsed.errors).toEqual({});
      expect(hasFilters(parsed.filters)).toBe(false);
    }
  });

  it("takes the first value of a repeated parameter", () => {
    expect(parseExpenseFilters({ q: ["taxi", "hotel"] }, context).filters).toEqual({ q: "taxi" });
  });

  it("accepts a user id in upper case", () => {
    expect(parseExpenseFilters({ payer: ALICE.toUpperCase() }, context).filters).toEqual({
      payer: ALICE,
    });
  });

  it("ignores and reports people who are malformed or not in the group", () => {
    const parsed = parseExpenseFilters({ payer: "not-a-user", participant: STRANGER }, context);
    expect(parsed.filters).toEqual({});
    expect(parsed.errors).toEqual({ payer: "invalid", participant: "invalid" });
    expect(parsed.values.payer).toBe("");
  });

  it("ignores and reports search text with control characters or longer than a description", () => {
    expect(parseExpenseFilters({ q: "a\u0000b" }, context)).toMatchObject({
      filters: {},
      errors: { q: "controlCharacters" },
    });
    const long = "x".repeat(101);
    const parsed = parseExpenseFilters({ q: long }, context);
    expect(parsed).toMatchObject({ filters: {}, errors: { q: "tooLong" } });
    // The text stays in the field so it can be corrected.
    expect(parsed.values.q).toBe(long);
    expect(parseExpenseFilters({ q: "x".repeat(100) }, context).filters.q).toHaveLength(100);
  });

  it("ignores and reports dates that are malformed, impossible or out of range", () => {
    for (const date of ["2026-02-30", "26-12-01", "yesterday", "1999-12-31", "2100-01-01"]) {
      const parsed = parseExpenseFilters({ from: date, to: date }, context);
      expect(parsed.filters).toEqual({});
      expect(parsed.errors).toEqual({ from: "invalid", to: "invalid" });
    }
  });

  it("keeps a range of one day and an open range", () => {
    expect(parseExpenseFilters({ from: "2026-12-05", to: "2026-12-05" }, context).filters).toEqual({
      from: "2026-12-05",
      to: "2026-12-05",
    });
    expect(parseExpenseFilters({ to: "2026-12-05" }, context).filters).toEqual({
      to: "2026-12-05",
    });
  });

  it("ignores both dates when the end lies before the start", () => {
    const parsed = parseExpenseFilters({ from: "2026-12-10", to: "2026-12-01" }, context);
    expect(parsed.filters).toEqual({});
    expect(parsed.errors).toEqual({ to: "beforeFrom" });
  });

  it("ignores and reports a currency that is not an ISO 4217 code", () => {
    for (const currency of ["EURO", "XYZ", "€"]) {
      const parsed = parseExpenseFilters({ currency, q: "taxi" }, context);
      expect(parsed.filters).toEqual({ q: "taxi" });
      expect(parsed.errors).toEqual({ currency: "invalid" });
    }
  });
});

describe("containsPattern", () => {
  it("wraps the text in wildcards", () => {
    expect(containsPattern("dinner")).toBe("%dinner%");
  });

  it("escapes LIKE wildcards and the escape character", () => {
    expect(containsPattern("100%_off\\")).toBe("%100\\%\\_off\\\\%");
  });
});

describe("currencyChoices", () => {
  it("offers the home currency and the used ones once, sorted", () => {
    expect(currencyChoices(["USD", "EUR", "CHF"], "EUR")).toEqual(["CHF", "EUR", "USD"]);
  });

  it("adds a chosen currency the group never used", () => {
    expect(currencyChoices([], "EUR", "JPY")).toEqual(["EUR", "JPY"]);
  });
});

describe("filterPeople", () => {
  it("lists members in the given order, then former people by email, each once", () => {
    const members = [
      { userId: BOB, email: "bob@example.test" },
      { userId: ALICE, email: "alice@example.test" },
    ];
    const onExpenses = [
      { userId: ALICE, email: "alice@example.test" },
      { userId: "z", email: "zed@example.test" },
      { userId: "c", email: "carol@example.test" },
      { userId: "z", email: "zed@example.test" },
    ];
    expect(filterPeople(members, onExpenses)).toEqual([
      { userId: BOB, email: "bob@example.test", isMember: true },
      { userId: ALICE, email: "alice@example.test", isMember: true },
      { userId: "c", email: "carol@example.test", isMember: false },
      { userId: "z", email: "zed@example.test", isMember: false },
    ]);
  });

  it("lists deleted accounts after the former people with an email, by user id", () => {
    const onExpenses = [
      { userId: "y", email: null },
      { userId: "x", email: null },
      { userId: "z", email: "zed@example.test" },
    ];
    expect(filterPeople([], onExpenses)).toEqual([
      { userId: "z", email: "zed@example.test", isMember: false },
      { userId: "x", email: null, isMember: false },
      { userId: "y", email: null, isMember: false },
    ]);
  });
});
