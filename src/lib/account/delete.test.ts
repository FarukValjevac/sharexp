import { describe, expect, it } from "vitest";
import { canDeleteAccount, nextCreator } from "./delete";

const group = (groupId: string, balanceMinor: number) => ({
  groupId,
  name: `Group ${groupId}`,
  currency: "EUR",
  balanceMinor,
});

describe("canDeleteAccount", () => {
  it("allows deletion with no groups or a zero balance everywhere", () => {
    expect(canDeleteAccount([])).toEqual({ allowed: true });
    expect(canDeleteAccount([group("a", 0), group("b", 0)])).toEqual({ allowed: true });
  });

  it("refuses with every group where the balance is not zero, owed or owing", () => {
    expect(canDeleteAccount([group("a", 0), group("b", -1), group("c", 2500)])).toEqual({
      allowed: false,
      groups: [group("b", -1), group("c", 2500)],
    });
  });
});

describe("nextCreator", () => {
  const at = (iso: string) => new Date(iso);

  it("picks the remaining member who joined earliest", () => {
    const members = [
      { userId: "creator", joinedAt: at("2026-12-01T10:00:00Z") },
      { userId: "late", joinedAt: at("2026-12-03T10:00:00Z") },
      { userId: "early", joinedAt: at("2026-12-02T10:00:00Z") },
    ];
    expect(nextCreator(members, "creator")).toBe("early");
  });

  it("breaks a tie on the join time by user id", () => {
    const same = at("2026-12-02T10:00:00Z");
    const members = [
      { userId: "creator", joinedAt: at("2026-12-01T10:00:00Z") },
      { userId: "b", joinedAt: same },
      { userId: "a", joinedAt: same },
    ];
    expect(nextCreator(members, "creator")).toBe("a");
  });

  it("is null when no other member is left", () => {
    expect(
      nextCreator([{ userId: "creator", joinedAt: at("2026-12-01T10:00:00Z") }], "creator"),
    ).toBe(null);
    expect(nextCreator([], "creator")).toBe(null);
  });
});
