import { describe, expect, it } from "vitest";
import { expiresAt, hashToken } from "@/lib/auth/tokens";
import { decryptText, DEVELOPMENT_INVITE_KEY } from "@/lib/encryption";
import {
  canRevokeInvite,
  decideInvite,
  generateInviteToken,
  INVITE_TTL_MS,
  type InviteLookup,
  invitePath,
  isInviteTokenShaped,
  newInvite,
} from "./invites";

const groupId = "6f1c3c1e-6a39-4bb5-8a51-5d3c1f0b2a10";
const now = new Date("2026-12-10T12:00:00Z");
const active: NonNullable<InviteLookup> = {
  groupId,
  groupName: "Flat",
  expiresAt: new Date("2026-12-11T12:00:00Z"),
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

describe("newInvite", () => {
  it("holds the hash and the encrypted token, not the token", () => {
    const token = generateInviteToken();
    const invite = newInvite(token, DEVELOPMENT_INVITE_KEY);
    expect(invite.tokenHash).toBe(hashToken(token));
    expect(decryptText(invite.tokenEncrypted, DEVELOPMENT_INVITE_KEY)).toBe(token);
    expect(JSON.stringify(invite)).not.toContain(token);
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

describe("INVITE_TTL_MS", () => {
  it("is 7 days", () => {
    expect(expiresAt(now, INVITE_TTL_MS)).toEqual(new Date("2026-12-17T12:00:00Z"));
  });
});

describe("decideInvite", () => {
  it("refuses an unknown token, signed in or not", () => {
    expect(decideInvite(undefined, true, now)).toEqual({ kind: "invalid" });
    expect(decideInvite(undefined, false, now)).toEqual({ kind: "invalid" });
  });

  it("refuses a revoked link, also for members", () => {
    const revoked = { ...active, revokedAt: new Date("2026-12-01T00:00:00Z") };
    expect(decideInvite(revoked, false, now)).toEqual({ kind: "invalid" });
    expect(decideInvite(revoked, true, now)).toEqual({ kind: "invalid" });
    expect(decideInvite({ ...revoked, isMember: true }, true, now)).toEqual({ kind: "invalid" });
  });

  it("accepts a link until just before it expires", () => {
    const lookup = { ...active, expiresAt: new Date(now.getTime() + 1) };
    expect(decideInvite(lookup, true, now).kind).toBe("join");
    expect(decideInvite(lookup, false, now).kind).toBe("signIn");
  });

  it("refuses a link from its expiry on, signed in or not, also for members", () => {
    for (const expiry of [now, new Date(now.getTime() - 1)]) {
      const expired = { ...active, expiresAt: expiry };
      expect(decideInvite(expired, false, now)).toEqual({ kind: "invalid" });
      expect(decideInvite(expired, true, now)).toEqual({ kind: "invalid" });
      expect(decideInvite({ ...expired, isMember: true }, true, now)).toEqual({ kind: "invalid" });
    }
  });

  it("sends a signed-out visitor of a valid link to sign in", () => {
    expect(decideInvite(active, false, now)).toEqual({ kind: "signIn" });
  });

  it("sends a member straight to the group", () => {
    expect(decideInvite({ ...active, isMember: true }, true, now)).toEqual({
      kind: "member",
      groupId,
    });
  });

  it("offers anyone else to join", () => {
    expect(decideInvite(active, true, now)).toEqual({ kind: "join", groupId, groupName: "Flat" });
  });
});

describe("canRevokeInvite", () => {
  it("lets only the creator revoke", () => {
    expect(canRevokeInvite("creator")).toBe(true);
    expect(canRevokeInvite("member")).toBe(false);
  });
});
