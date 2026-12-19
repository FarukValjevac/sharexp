import { describe, expect, it } from "vitest";
import { balanceLines, formerWithBalance } from "./balance-lines";
import { computeBalances } from "./balances";

const a = { userId: "a0000000-0000-4000-8000-000000000000", email: "a@example.test" };
const b = { userId: "b0000000-0000-4000-8000-000000000000", email: "b@example.test" };
const c = { userId: "c0000000-0000-4000-8000-000000000000", email: "c@example.test" };
const d = { userId: "d0000000-0000-4000-8000-000000000000", email: "d@example.test" };

describe("balanceLines", () => {
  it("shows 30.00 paid by A among A, B and C as A is owed 20.00, B and C owe 10.00", () => {
    const balances = computeBalances([
      {
        paidBy: a.userId,
        amountMinor: 3000,
        shares: [
          { userId: a.userId, amountMinor: 1000 },
          { userId: b.userId, amountMinor: 1000 },
          { userId: c.userId, amountMinor: 1000 },
        ],
      },
    ]);
    expect(balanceLines([a, b, c], balances, [])).toEqual([
      { ...a, balanceMinor: 2000, isMember: true },
      { ...b, balanceMinor: -1000, isMember: true },
      { ...c, balanceMinor: -1000, isMember: true },
    ]);
  });

  it("keeps members in the given join order and shows settled members as zero", () => {
    const balances = new Map([[a.userId, 0]]);
    expect(balanceLines([c, a, b], balances, [])).toEqual([
      { ...c, balanceMinor: 0, isMember: true },
      { ...a, balanceMinor: 0, isMember: true },
      { ...b, balanceMinor: 0, isMember: true },
    ]);
  });

  it("lists former members with a balance after the members, by user id, and drops settled ones", () => {
    const balances = new Map([
      [a.userId, 500],
      [d.userId, -300],
      [c.userId, -200],
      [b.userId, 0],
    ]);
    expect(balanceLines([a], balances, [d, c])).toEqual([
      { ...a, balanceMinor: 500, isMember: true },
      { ...c, balanceMinor: -200, isMember: false },
      { ...d, balanceMinor: -300, isMember: false },
    ]);
  });

  it("refuses to drop a former member with a balance whose email is missing", () => {
    expect(() => balanceLines([a], new Map([[b.userId, 100]]), [])).toThrow();
  });
});

describe("formerWithBalance", () => {
  it("names only non-members whose balance is not zero", () => {
    const balances = new Map([
      [a.userId, 100],
      [b.userId, 0],
      [c.userId, -100],
    ]);
    expect(formerWithBalance(new Set([a.userId]), balances)).toEqual([c.userId]);
  });
});
