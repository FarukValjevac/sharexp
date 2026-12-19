import { describe, expect, it } from "vitest";
import {
  checkLoginToken,
  expiresAt,
  generateToken,
  hashToken,
  isTokenShaped,
  LOGIN_TOKEN_TTL_MS,
  SESSION_TTL_MS,
  TOKEN_BYTES,
} from "./tokens";

const NOW = new Date("2026-03-01T12:00:00Z");

describe("generateToken", () => {
  it("draws 32 random bytes and encodes them as base64url", () => {
    const sizes: number[] = [];
    const token = generateToken((size) => {
      sizes.push(size);
      return Buffer.alloc(size, 0xff);
    });
    expect(sizes).toEqual([TOKEN_BYTES]);
    expect(TOKEN_BYTES).toBeGreaterThanOrEqual(32);
    expect(token).toBe(Buffer.alloc(32, 0xff).toString("base64url"));
  });

  it("returns a different, token-shaped value on each call", () => {
    const a = generateToken();
    const b = generateToken();
    expect(a).not.toBe(b);
    expect(isTokenShaped(a)).toBe(true);
    expect(isTokenShaped(b)).toBe(true);
  });
});

describe("hashToken", () => {
  it("returns the hex SHA-256 of the token, never the token itself", () => {
    expect(hashToken("abc")).toBe(
      "ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad",
    );
    const token = generateToken();
    expect(hashToken(token)).not.toContain(token);
  });

  it("is stable for the same token and differs for another one", () => {
    const token = generateToken();
    expect(hashToken(token)).toBe(hashToken(token));
    expect(hashToken(token)).not.toBe(hashToken(generateToken()));
  });
});

describe("isTokenShaped", () => {
  it("rejects values that cannot come from generateToken", () => {
    expect(isTokenShaped(undefined)).toBe(false);
    expect(isTokenShaped(42)).toBe(false);
    expect(isTokenShaped("")).toBe(false);
    expect(isTokenShaped("short")).toBe(false);
    expect(isTokenShaped(`${"a".repeat(42)}=`)).toBe(false);
    expect(isTokenShaped("a".repeat(44))).toBe(false);
  });
});

describe("expiry", () => {
  it("makes sign-in links valid for 15 minutes and sessions for 30 days", () => {
    expect(expiresAt(NOW, LOGIN_TOKEN_TTL_MS)).toEqual(new Date("2026-03-01T12:15:00Z"));
    expect(expiresAt(NOW, SESSION_TTL_MS)).toEqual(new Date("2026-03-31T12:00:00Z"));
  });
});

describe("checkLoginToken", () => {
  const fresh = { expiresAt: expiresAt(NOW, LOGIN_TOKEN_TTL_MS), usedAt: null };

  it("accepts an unused token before its expiry", () => {
    expect(checkLoginToken(fresh, NOW)).toEqual({ ok: true });
    expect(checkLoginToken(fresh, new Date(fresh.expiresAt.getTime() - 1))).toEqual({ ok: true });
  });

  it("refuses an unknown token", () => {
    expect(checkLoginToken(undefined, NOW)).toEqual({ ok: false, reason: "unknown" });
  });

  it("refuses a token that was already used (single use)", () => {
    expect(checkLoginToken({ ...fresh, usedAt: NOW }, NOW)).toEqual({
      ok: false,
      reason: "used",
    });
  });

  it("refuses a token at and after its expiry", () => {
    expect(checkLoginToken(fresh, fresh.expiresAt)).toEqual({ ok: false, reason: "expired" });
    expect(checkLoginToken(fresh, new Date("2026-03-01T13:00:00Z"))).toEqual({
      ok: false,
      reason: "expired",
    });
  });
});
