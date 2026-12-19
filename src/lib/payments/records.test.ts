import { describe, expect, it } from "vitest";
import { computeBalances } from "@/lib/expenses/balances";
import {
  assertStorablePayment,
  isPaymentId,
  partiesOnPayment,
  paymentAsExpense,
  paymentParties,
} from "./records";

const A = "a0000000-0000-4000-8000-000000000000";
const B = "b0000000-0000-4000-8000-000000000000";
const C = "c0000000-0000-4000-8000-000000000000";

const payment = { fromUserId: A, toUserId: B, amountMinor: 500, paidOn: "2026-12-19", note: null };

describe("isPaymentId", () => {
  it("accepts a uuid and nothing else", () => {
    expect(isPaymentId(A)).toBe(true);
    expect(isPaymentId("not-a-uuid")).toBe(false);
    expect(isPaymentId(undefined)).toBe(false);
  });
});

describe("assertStorablePayment", () => {
  it("passes a valid payment", () => {
    expect(() => assertStorablePayment(payment)).not.toThrow();
  });

  it.each([
    { toUserId: A },
    { amountMinor: 0 },
    { amountMinor: 1.5 },
    { amountMinor: 1_000_000_001 },
    { note: "x".repeat(201) },
  ])("throws for %o", (change) => {
    expect(() => assertStorablePayment({ ...payment, ...change })).toThrow(
      "Payment is not storable",
    );
  });
});

describe("paymentAsExpense", () => {
  it("raises the sender's balance and lowers the receiver's by the amount", () => {
    const expense = { paidBy: B, amountMinor: 1000, shares: [{ userId: A, amountMinor: 1000 }] };
    const balances = computeBalances([expense, paymentAsExpense(payment)]);
    expect(balances.get(A)).toBe(-500);
    expect(balances.get(B)).toBe(500);
  });

  it("settles a debt exactly", () => {
    const expense = { paidBy: B, amountMinor: 500, shares: [{ userId: A, amountMinor: 500 }] };
    const balances = computeBalances([expense, paymentAsExpense(payment)]);
    expect([...balances.values()]).toEqual([0, 0]);
  });
});

describe("paymentParties", () => {
  const lines = [
    { userId: B, email: "b@example.test", balanceMinor: 0, isMember: true },
    { userId: A, email: "a@example.test", balanceMinor: 0, isMember: true },
    { userId: C, email: "c@example.test", balanceMinor: -5, isMember: false },
  ];

  it("offers the balance lines in their order", () => {
    expect(paymentParties(lines).map((p) => [p.userId, p.isMember])).toEqual([
      [B, true],
      [A, true],
      [C, false],
    ]);
  });

  it("adds kept parties that are not on the lines, each once", () => {
    const gone = {
      userId: "d0000000-0000-4000-8000-000000000000",
      email: "d@x.test",
      isMember: false,
    };
    const keep = [{ userId: A, email: "a@example.test", isMember: false }, gone];
    const parties = paymentParties(lines, keep);
    expect(parties.map((p) => p.userId)).toEqual([B, A, C, gone.userId]);
    expect(parties[1]?.isMember).toBe(true);
  });
});

describe("partiesOnPayment", () => {
  const stored = {
    fromUserId: A,
    toUserId: C,
    fromEmail: "a@example.test",
    toEmail: "c@example.test",
  };

  it("names the sender and the receiver, as former members until the lines say otherwise", () => {
    expect(partiesOnPayment(stored)).toEqual([
      { userId: A, email: "a@example.test", isMember: false },
      { userId: C, email: "c@example.test", isMember: false },
    ]);
  });

  it("keeps a settled former party selectable when editing, and current members as members", () => {
    const lines = [{ userId: A, email: "a@example.test", balanceMinor: 0, isMember: true }];
    expect(paymentParties(lines, partiesOnPayment(stored))).toEqual([
      { userId: A, email: "a@example.test", isMember: true },
      { userId: C, email: "c@example.test", isMember: false },
    ]);
  });
});
