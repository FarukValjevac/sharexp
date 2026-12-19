import { describe, expect, it } from "vitest";
import {
  canRevokeInvite,
  decideInvite,
  generateInviteToken,
  type InviteLookup,
  invitePath,
  isInviteTokenShaped,
} from "./invites";

const groupId = "6f1c3c1e-6a39-4bb5-8a51-5d3c1f0b2a10";
const active: NonNullable<InviteLookup> = {
  groupId,
  groupName: "Flat",
  revokedAt: null,
  isMember: false,
};

describe("generateInviteToken", () => {
  it("makes 32 random bytes as 43 base64url characters", () => {
    const token = generateInviteToken((size) => Buffer.alloc(size, 0xff));
    expect(token).toBe("_".repeat(42) + "8");
    expect(isInviteTokenShaped(token)).toBe(true);
  });

  it("makes a different token every time", () => {
    expect(generateInviteToken()).not.toBe(generateInviteToken());
  });
});

describe("isInviteTokenShaped", () => {
  it("rejects anything that is not a token", () => {
    for (const value of [
      "",
      "abc",
      "a".repeat(42),
      "a".repeat(44),
      `${"a".repeat(42)}/`,
      null,
      1,
    ]) {
      expect(isInviteTokenShaped(value)).toBe(false);
    }
  });
});

describe("invitePath", () => {
  it("puts the token in the path", () => {
    expect(invitePath("a".repeat(43))).toBe(`/invite/${"a".repeat(43)}`);
  });
});

describe("decideInvite", () => {
  it("refuses an unknown token, signed in or not", () => {
    expect(decideInvite(undefined, true)).toEqual({ kind: "invalid" });
    expect(decideInvite(undefined, false)).toEqual({ kind: "invalid" });
  });

  it("refuses a revoked link, also for members", () => {
    const revoked = { ...active, revokedAt: new Date("2026-12-01T00:00:00Z") };
    expect(decideInvite(revoked, false)).toEqual({ kind: "invalid" });
    expect(decideInvite(revoked, true)).toEqual({ kind: "invalid" });
    expect(decideInvite({ ...revoked, isMember: true }, true)).toEqual({ kind: "invalid" });
  });

  it("sends a signed-out visitor of a valid link to sign in", () => {
    expect(decideInvite(active, false)).toEqual({ kind: "signIn" });
  });

  it("sends a member straight to the group", () => {
    expect(decideInvite({ ...active, isMember: true }, true)).toEqual({ kind: "member", groupId });
  });

  it("offers anyone else to join", () => {
    expect(decideInvite(active, true)).toEqual({ kind: "join", groupId, groupName: "Flat" });
  });
});

describe("canRevokeInvite", () => {
  it("lets only the creator revoke", () => {
    expect(canRevokeInvite("creator")).toBe(true);
    expect(canRevokeInvite("member")).toBe(false);
  });
});
