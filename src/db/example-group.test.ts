import { describe, expect, it } from "vitest";
import { computeBalances } from "@/lib/expenses/balances";
import { assertStorableConversion, assertStorableExpense } from "@/lib/expenses/records";
import { SPLIT_MODES } from "@/lib/expenses/split";
import { assertStorablePayment, paymentAsExpense } from "@/lib/payments/records";
import { suggestTransfers } from "@/lib/settle/transfers";
import { exampleExpenses, examplePayment, seedRefusal } from "./example-group";

describe("example group", () => {
  const expenses = exampleExpenses("anna", "ben", "cleo");
  const payment = examplePayment("anna", "ben");

  it("has only expenses and a payment that the app would store", () => {
    for (const expense of expenses) {
      expect(() => assertStorableExpense(expense)).not.toThrow();
      expect(() => assertStorableConversion(expense, "EUR")).not.toThrow();
    }
    expect(() => assertStorablePayment(payment)).not.toThrow();
  });

  it("covers every split mode", () => {
    expect(new Set(expenses.map((expense) => expense.splitMode))).toEqual(new Set(SPLIT_MODES));
  });

  it("converts the one foreign expense with the recorded rate of the last day before it", () => {
    const foreign = expenses.filter((expense) => expense.original.currency !== "EUR");
    expect(foreign).toHaveLength(1);
    expect(foreign[0]).toMatchObject({
      currency: "EUR",
      spentOn: "2026-12-12",
      original: { amountMinor: 10000, currency: "USD", rateDate: "2026-12-11", toPerEur: "1" },
    });
  });

  it("leaves something to settle", () => {
    const balances = computeBalances([...expenses, paymentAsExpense(payment)]);
    expect(suggestTransfers(balances).length).toBeGreaterThan(0);
  });
});

describe("seedRefusal", () => {
  it.each(["localhost", "127.0.0.1", "::1"])("allows the local host %s", (host) => {
    expect(seedRefusal("development", [host])).toBeNull();
    expect(seedRefusal(undefined, [host])).toBeNull();
  });

  it("refuses production, even on a local host", () => {
    expect(seedRefusal("production", ["localhost"])).toMatch(/production/);
  });

  it.each([[["db.example.com"]], [["localhost", "db.example.com"]], [["localhost.example.com"]]])(
    "refuses the hosts %j",
    (hosts) => {
      expect(seedRefusal("development", hosts)).toMatch(/example\.com/);
    },
  );
});
