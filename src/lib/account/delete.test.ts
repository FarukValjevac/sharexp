import { describe, expect, it } from "vitest";
import { canDeleteAccount, nextCreator } from "./delete";

const group = (groupId: string, balanceMinor: number, isMember = true) => ({
  groupId,
  name: `Group ${groupId}`,
  currency: "EUR",
  balanceMinor,
  isMember,
});

describe("canDeleteAccount", () => {
  it("allows deletion with no groups or a zero balance everywhere", () => {
    expect(canDeleteAccount([])).toEqual({ allowed: true, openGroups: [] });
    expect(canDeleteAccount([group("a", 0), group("b", 0, false)])).toEqual({
      allowed: true,
      openGroups: [],
    });
  });

  it("refuses with every current group where the balance is not zero, owed or owing", () => {
    expect(canDeleteAccount([group("a", 0), group("b", -1), group("c", 2500)])).toEqual({
      allowed: false,
      groups: [group("b", -1), group("c", 2500)],
    });
  });

  it("allows deletion with a balance in former groups and names them, owed or owing", () => {
    expect(
      canDeleteAccount([
        group("a", 0),
        group("b", -1, false),
        group("c", 0, false),
        group("d", 2500, false),
      ]),
    ).toEqual({ allowed: true, openGroups: [group("b", -1, false), group("d", 2500, false)] });
  });

  it("names only the current groups when both a current and a former group have a balance", () => {
    expect(canDeleteAccount([group("a", -1, false), group("b", 500)])).toEqual({
      allowed: false,
      groups: [group("b", 500)],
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
