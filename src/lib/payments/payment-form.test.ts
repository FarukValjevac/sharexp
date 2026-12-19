import { describe, expect, it } from "vitest";
import { parsePaymentForm, storedPaymentValues } from "./payment-form";

const A = "a0000000-0000-4000-8000-000000000000";
const B = "b0000000-0000-4000-8000-000000000000";
const OUTSIDER = "f0000000-0000-4000-8000-000000000000";
const context = { currency: "EUR", partyIds: [A, B] };

type Fields = { from?: string; to?: string; amount?: string; paidOn?: string; note?: string };

function form(fields: Fields = {}): FormData {
  const data = new FormData();
  data.set("from", fields.from ?? A);
  data.set("to", fields.to ?? B);
  data.set("amount", fields.amount ?? "12,50");
  data.set("paidOn", fields.paidOn ?? "2026-12-19");
  data.set("note", fields.note ?? "");
  return data;
}

const errorsOf = (fields: Fields, ctx = context) => {
  const result = parsePaymentForm(form(fields), ctx);
  if (result.ok) throw new Error("expected errors");
  return result.errors;
};

describe("parsePaymentForm", () => {
  it("accepts a valid payment and stores a blank note as null", () => {
    expect(parsePaymentForm(form({ note: "   " }), context)).toEqual({
      ok: true,
      data: { fromUserId: A, toUserId: B, amountMinor: 1250, paidOn: "2026-12-19", note: null },
    });
  });

  it("trims and keeps a note of up to 200 characters", () => {
    const note = "€".repeat(200);
    const result = parsePaymentForm(form({ note: ` ${note} ` }), context);
    expect(result.ok && result.data.note).toBe(note);
  });

  it("refuses a longer note or one with control characters", () => {
    expect(errorsOf({ note: "x".repeat(201) })).toEqual({ note: "tooLong" });
    expect(errorsOf({ note: "a\u0000b" })).toEqual({ note: "controlCharacters" });
  });

  it("refuses paying oneself", () => {
    expect(errorsOf({ to: A })).toEqual({ to: "same" });
  });

  it("refuses parties that are not allowed", () => {
    expect(errorsOf({ from: OUTSIDER })).toEqual({ from: "invalid" });
    expect(errorsOf({ to: OUTSIDER })).toEqual({ to: "invalid" });
    expect(errorsOf({ from: "", to: "" })).toEqual({ from: "invalid", to: "invalid" });
  });

  it("allows a former member passed as a party", () => {
    const result = parsePaymentForm(form({ from: OUTSIDER }), {
      ...context,
      partyIds: [A, B, OUTSIDER],
    });
    expect(result.ok).toBe(true);
  });

  it("refuses an amount that is zero, negative, too precise or too large", () => {
    expect(errorsOf({ amount: "0" }).amount).toBe("not_positive");
    expect(errorsOf({ amount: "-5" }).amount).toBeDefined();
    expect(errorsOf({ amount: "1.234" }).amount).toBeDefined();
    expect(errorsOf({ amount: "10000000.01" }).amount).toBeDefined();
    expect(errorsOf({ amount: "" }).amount).toBeDefined();
  });

  it("accepts the smallest and largest amounts", () => {
    const smallest = parsePaymentForm(form({ amount: "0.01" }), context);
    const largest = parsePaymentForm(form({ amount: "10000000" }), context);
    expect(smallest.ok && smallest.data.amountMinor).toBe(1);
    expect(largest.ok && largest.data.amountMinor).toBe(1_000_000_000);
  });

  it("follows the currency's minor digits", () => {
    const result = parsePaymentForm(form({ amount: "500" }), { ...context, currency: "JPY" });
    expect(result.ok && result.data.amountMinor).toBe(500);
    expect(errorsOf({ amount: "5.5" }, { ...context, currency: "JPY" }).amount).toBeDefined();
  });

  it("refuses dates that are malformed, impossible or out of range", () => {
    for (const paidOn of ["", "19.12.2026", "2026-02-30", "1999-12-31", "2100-01-01"]) {
      expect(errorsOf({ paidOn })).toEqual({ paidOn: "invalid" });
    }
  });

  it("gives back what was typed after an error", () => {
    const result = parsePaymentForm(form({ amount: "abc", note: "hi" }), context);
    expect(result).toMatchObject({
      ok: false,
      values: { from: A, to: B, amount: "abc", paidOn: "2026-12-19", note: "hi" },
    });
  });
});

describe("storedPaymentValues", () => {
  it("shows a stored payment as form values that parse back to it", () => {
    const stored = {
      fromUserId: A,
      toUserId: B,
      amountMinor: 1205,
      paidOn: "2026-01-02",
      note: null,
    };
    const values = storedPaymentValues(stored, "EUR");
    expect(values).toEqual({ from: A, to: B, amount: "12.05", paidOn: "2026-01-02", note: "" });
    const data = new FormData();
    for (const [name, value] of Object.entries(values)) data.set(name, value);
    expect(parsePaymentForm(data, context)).toEqual({ ok: true, data: stored });
  });
});
