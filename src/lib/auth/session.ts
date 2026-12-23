import "server-only";

import { and, eq, gt, lt } from "drizzle-orm";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { cache } from "react";
import { db } from "@/db/client";
import { sessions, users } from "@/db/schema";
import { signInPath } from "./safe-next";
import { SESSION_COOKIE, sessionCookieOptions } from "./session-cookie";
import { expiresAt, generateToken, hashToken, isTokenShaped, SESSION_TTL_MS } from "./tokens";

export type CurrentUser = { id: string; email: string };

/** The user for a normalised email, created on first sign-in. */
export async function findOrCreateUser(email: string): Promise<CurrentUser> {
  const [user] = await db
    .insert(users)
    .values({ email })
    // A no-op update so `returning` also yields the row when it already exists.
    .onConflictDoUpdate({ target: users.email, set: { email } })
    .returning({ id: users.id });
  if (!user) throw new Error("Could not create user");
  // A deleted account has no email any more, so the same address always gets a new, empty account.
  return { id: user.id, email };
}

/** Starts a 30-day session for the user and sets the session cookie. */
export async function createSession(userId: string, now: Date = new Date()): Promise<void> {
  const token = generateToken();
  const expiry = expiresAt(now, SESSION_TTL_MS);
  await db.delete(sessions).where(and(eq(sessions.userId, userId), lt(sessions.expiresAt, now)));
  await db.insert(sessions).values({ tokenHash: hashToken(token), userId, expiresAt: expiry });
  (await cookies()).set(
    SESSION_COOKIE,
    token,
    sessionCookieOptions({ production: process.env.NODE_ENV === "production", expiresAt: expiry }),
  );
}

/** The signed-in user, or null. Cached per request. */
export const getCurrentUser = cache(async (): Promise<CurrentUser | null> => {
  const token = (await cookies()).get(SESSION_COOKIE)?.value;
  if (!isTokenShaped(token)) return null;
  const [row] = await db
    .select({ id: users.id, email: users.email })
    .from(sessions)
    .innerJoin(users, eq(users.id, sessions.userId))
    .where(and(eq(sessions.tokenHash, hashToken(token)), gt(sessions.expiresAt, new Date())))
    .limit(1);
  // A deleted account has no sessions; its email is null, which also rules it out here.
  return row?.email ? { id: row.id, email: row.email } : null;
});

/** The signed-in user; otherwise redirects to sign-in, returning to `nextPath` afterwards. */
export async function requireUser(nextPath?: string): Promise<CurrentUser> {
  const user = await getCurrentUser();
  if (!user) redirect(signInPath(nextPath));
  return user;
}

/** Ends every session of the user, on all devices. The cookie of this browser stays. */
export async function deleteUserSessions(userId: string): Promise<void> {
  await db.delete(sessions).where(eq(sessions.userId, userId));
}

/** Ends the current session: deletes its row and clears the cookie. */
export async function deleteCurrentSession(): Promise<void> {
  const jar = await cookies();
  const token = jar.get(SESSION_COOKIE)?.value;
  if (isTokenShaped(token)) {
    await db.delete(sessions).where(eq(sessions.tokenHash, hashToken(token)));
  }
  jar.delete({ name: SESSION_COOKIE, path: "/" });
}
