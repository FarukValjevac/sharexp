import "server-only";

import { and, eq, gt, isNull, lt } from "drizzle-orm";
import { db } from "@/db/client";
import { loginTokens } from "@/db/schema";
import { decryptText, encryptText, inviteKey } from "@/lib/encryption";
import { safeNextPath } from "./safe-next";
import {
  checkLoginToken,
  expiresAt,
  generateToken,
  hashToken,
  isTokenShaped,
  LOGIN_TOKEN_TTL_MS,
  type LoginTokenCheck,
} from "./tokens";

/** Expired links are kept a day (so a late click still reads "expired"), then deleted. */
const KEEP_EXPIRED_MS = 24 * 60 * 60 * 1000;

/**
 * Stores a new sign-in link for a normalised email and returns the raw token for the mail.
 * An unsafe `next` is dropped; a safe one is stored encrypted, because it can be an invite link.
 */
export async function createLoginToken(
  email: string,
  next: unknown,
  now: Date = new Date(),
): Promise<string> {
  const token = generateToken();
  const path = safeNextPath(next);
  await db
    .delete(loginTokens)
    .where(lt(loginTokens.expiresAt, new Date(now.getTime() - KEEP_EXPIRED_MS)));
  await db.insert(loginTokens).values({
    tokenHash: hashToken(token),
    email,
    next: path && encryptText(path, inviteKey()),
    expiresAt: expiresAt(now, LOGIN_TOKEN_TTL_MS),
  });
  return token;
}

export type ConsumedLoginToken =
  { ok: true; email: string; next: string | null } | Extract<LoginTokenCheck, { ok: false }>;

/**
 * Marks a sign-in token used and returns its email and next path, null when that cannot be decrypted
 * (stored before it was encrypted, or `INVITE_KEY` changed). Single use: of two concurrent
 * calls with the same token only one succeeds, the other gets `used`.
 */
export async function consumeLoginToken(
  token: unknown,
  now: Date = new Date(),
): Promise<ConsumedLoginToken> {
  if (!isTokenShaped(token)) return { ok: false, reason: "unknown" };

  const [row] = await db
    .select()
    .from(loginTokens)
    .where(eq(loginTokens.tokenHash, hashToken(token)))
    .limit(1);
  const check = checkLoginToken(row, now);
  if (!check.ok) return check;
  if (!row) return { ok: false, reason: "unknown" };

  const [used] = await db
    .update(loginTokens)
    .set({ usedAt: now })
    .where(
      and(eq(loginTokens.id, row.id), isNull(loginTokens.usedAt), gt(loginTokens.expiresAt, now)),
    )
    .returning({ email: loginTokens.email, next: loginTokens.next });
  if (!used) {
    const [current] = await db
      .select()
      .from(loginTokens)
      .where(eq(loginTokens.id, row.id))
      .limit(1);
    const recheck = checkLoginToken(current, now);
    return recheck.ok ? { ok: false, reason: "used" } : recheck;
  }
  const next = used.next && decryptText(used.next, inviteKey());
  return { ok: true, email: used.email, next: safeNextPath(next) };
}
