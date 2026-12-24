import { createHash, randomBytes } from "node:crypto";

/** Random bytes per token: 32 bytes = 256 bits, encoded as 43 base64url characters. */
export const TOKEN_BYTES = 32;
/** A sign-in link works for 15 minutes. */
export const LOGIN_TOKEN_TTL_MS = 15 * 60 * 1000;
/** A session lasts 30 days. */
export const SESSION_TTL_MS = 30 * 24 * 60 * 60 * 1000;

const TOKEN_PATTERN = /^[A-Za-z0-9_-]{43}$/;

/** A new random token for a sign-in link or a session cookie (base64url, URL- and cookie-safe). */
export function generateToken(random: (size: number) => Buffer = randomBytes): string {
  return random(TOKEN_BYTES).toString("base64url");
}

/** The value stored in the database: hex SHA-256 of the token. The token itself is never stored in clear text. */
export function hashToken(token: string): string {
  return createHash("sha256").update(token, "utf8").digest("hex");
}

/** True when the value has the shape of a token from `generateToken`; anything else is never looked up. */
export function isTokenShaped(value: unknown): value is string {
  return typeof value === "string" && TOKEN_PATTERN.test(value);
}

export function expiresAt(now: Date, ttlMs: number): Date {
  return new Date(now.getTime() + ttlMs);
}

/** True while `now` is before the expiry; a token is expired from its expiry instant on. */
export function isActive(expiry: Date, now: Date): boolean {
  return now.getTime() < expiry.getTime();
}

export type LoginTokenState = { expiresAt: Date; usedAt: Date | null };

export type LoginTokenCheck = { ok: true } | { ok: false; reason: "unknown" | "used" | "expired" };

/** Whether a stored sign-in token (or none found) may sign someone in at `now`. */
export function checkLoginToken(row: LoginTokenState | undefined, now: Date): LoginTokenCheck {
  if (!row) return { ok: false, reason: "unknown" };
  if (row.usedAt) return { ok: false, reason: "used" };
  if (!isActive(row.expiresAt, now)) return { ok: false, reason: "expired" };
  return { ok: true };
}
