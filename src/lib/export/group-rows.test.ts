import { describe, expect, it } from "vitest";
import { toCsv } from "./csv";
import { type CsvExpense, type CsvPayment, GROUP_CSV_HEADER, groupCsvRows } from "./group-rows";

const at = (iso: string) => new Date(iso);

const dinner: CsvExpense = {
  spentOn: "2026-12-03",
  description: "Dinner",
  payerEmail: "a@example.test",
  participantEmails: ["a@example.test", "b@example.test"],
  amountMinor: 123450,
  currency: "EUR",
  original: { amountMinor: 123450, currency: "EUR", rateDate: "2026-12-03" },
  createdAt: at("2026-12-03T18:00:00Z"),
};

const taxi: CsvExpense = {
  spentOn: "2026-12-01",
  description: "Taxi",
  payerEmail: "b@example.test",
  participantEmails: ["b@example.test"],
  amountMinor: 9342,
  currency: "EUR",
  original: { amountMinor: 10000, currency: "USD", rateDate: "2026-11-30" },
  createdAt: at("2026-12-05T09:00:00Z"),
};

const payback: CsvPayment = {
  paidOn: "2026-12-03",
  note: null,
  fromEmail: "b@example.test",
  toEmail: "a@example.test",
  amountMinor: 5,
  currency: "EUR",
  createdAt: at("2026-12-03T17:00:00Z"),
};

describe("groupCsvRows", () => {
  it("starts with the header", () => {
    expect(groupCsvRows([], [])).toEqual([GROUP_CSV_HEADER]);
    expect(GROUP_CSV_HEADER).toEqual([
      "type",
      "date",
      "description",
      "paid by",
      "paid to",
      "participants",
      "original amount",
      "original currency",
      "amount",
      "home currency",
      "rate date",
    ]);
  });

  it("shows a deleted account as Deleted member in every person column", () => {
    const rows = groupCsvRows(
      [{ ...dinner, payerEmail: null, participantEmails: [null, "b@example.test"] }],
      [{ ...payback, fromEmail: "b@example.test", toEmail: null }],
    );
    // The payment was recorded first on the same day.
    expect(rows[1]?.slice(3, 6)).toEqual(["b@example.test", "Deleted member", ""]);
    expect(rows[2]?.slice(3, 6)).toEqual(["Deleted member", "", "Deleted member; b@example.test"]);
  });

  it("writes one row per expense and payment, oldest date first, then by when recorded", () => {
    const rows = groupCsvRows([dinner, taxi], [payback]);
    expect(rows.slice(1)).toEqual([
      [
        "expense",
        "2026-12-01",
        "Taxi",
        "b@example.test",
        "",
        "b@example.test",
        "100.00",
        "USD",
        "93.42",
        "EUR",
        "2026-11-30",
      ],
      [
        "payment",
        "2026-12-03",
        "",
        "b@example.test",
        "a@example.test",
        "",
        "0.05",
        "EUR",
        "0.05",
        "EUR",
        "",
      ],
      [
        "expense",
        "2026-12-03",
        "Dinner",
        "a@example.test",
        "",
        "a@example.test; b@example.test",
        "1234.50",
        "EUR",
        "1234.50",
        "EUR",
        "2026-12-03",
      ],
    ]);
  });

  it("writes amounts with the currency's own minor digits and a payment's note as its description", () => {
    const yen: CsvExpense = {
      ...dinner,
      original: { amountMinor: 1500, currency: "JPY", rateDate: "2026-12-02" },
      amountMinor: 912,
    };
    const noted: CsvPayment = { ...payback, note: "Rent, December", amountMinor: 70000 };
    const rows = groupCsvRows([yen], [noted]);
    const expense = rows.find((row) => row[0] === "expense");
    const payment = rows.find((row) => row[0] === "payment");
    expect(expense?.slice(6, 9)).toEqual(["1500", "JPY", "9.12"]);
    expect(payment?.[2]).toBe("Rent, December");
    expect(payment?.[6]).toBe("700.00");
  });

  it("puts an expense before a payment recorded at the same moment on the same day", () => {
    const same = { ...payback, createdAt: dinner.createdAt };
    const rows = groupCsvRows([dinner], [same]);
    expect(rows.map((row) => row[0])).toEqual(["type", "expense", "payment"]);
  });

  it("turns into CSV with quoted and guarded cells", () => {
    const tricky: CsvExpense = { ...dinner, description: '=1+1, "two"' };
    expect(toCsv(groupCsvRows([tricky], [])).split("\r\n")[1]).toBe(
      `expense,2026-12-03,"'=1+1, ""two""",a@example.test,,a@example.test; b@example.test,1234.50,EUR,1234.50,EUR,2026-12-03`,
    );
  });
});
