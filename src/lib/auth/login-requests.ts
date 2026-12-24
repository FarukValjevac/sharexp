import "server-only";

import { randomUUID } from "node:crypto";
import { and, count, eq, gte, lt, sql } from "drizzle-orm";
import { db } from "@/db/client";
import { loginRequests } from "@/db/schema";
import { UNTRUSTED_IP_KEY } from "./client-ip";
import { decideLoginRateLimit, rateLimitWindowStart, type RateLimitDecision } from "./rate-limit";

/** An allowed request carries the id of its row, for `uncountLoginRequestForEmail`. */
export type RecordedLoginRequest =
  { allowed: true; id: string } | Extract<RateLimitDecision, { allowed: false }>;

/**
 * Checks the limits for one more sign-in link (per email and IP, per email, per IP; no per-IP limit
 * when `ip` is null, the unknown address in local use) and, when allowed, records the request. Refused requests
 * are not recorded, so a flood does not extend the lockout.
 *
 * Check and insert run in one transaction under advisory locks on the email and the IP, so
 * concurrent requests cannot all count the same total and pass together.
 */
export async function recordLoginRequest(
  email: string,
  ip: string | null,
  now: Date = new Date(),
): Promise<RecordedLoginRequest> {
  const ipKey = ip ?? UNTRUSTED_IP_KEY;
  const since = rateLimitWindowStart(now);
  await db.delete(loginRequests).where(lt(loginRequests.createdAt, since));

  return db.transaction(async (tx) => {
    // Two-key locks: the first key (1 = email, 2 = IP) keeps the two kinds apart. Always taken in
    // the same order, so two requests cannot deadlock; released at commit or rollback.
    await tx.execute(sql`select pg_advisory_xact_lock(1, hashtext(${email}))`);
    await tx.execute(sql`select pg_advisory_xact_lock(2, hashtext(${ipKey}))`);

    const [byEmail] = await tx
      .select({ n: count() })
      .from(loginRequests)
      .where(and(eq(loginRequests.email, email), gte(loginRequests.createdAt, since)));
    const [byEmailAndIp] = await tx
      .select({ n: count() })
      .from(loginRequests)
      .where(
        and(
          eq(loginRequests.email, email),
          eq(loginRequests.ip, ipKey),
          gte(loginRequests.createdAt, since),
        ),
      );
    const [byIp] = await tx
      .select({ n: count() })
      .from(loginRequests)
      .where(and(eq(loginRequests.ip, ipKey), gte(loginRequests.createdAt, since)));

    const decision = decideLoginRateLimit({
      emailAndIp: byEmailAndIp?.n ?? 0,
      email: byEmail?.n ?? 0,
      ip: ip === null ? null : (byIp?.n ?? 0),
    });
    if (!decision.allowed) return decision;
    const id = randomUUID();
    await tx.insert(loginRequests).values({ id, email, ip: ipKey, createdAt: now });
    return { allowed: true, id };
  });
}

/**
 * Stops counting a request for its email because no link was mailed, so the email limits never refuse
 * someone who has no link to use. The row keeps counting for the IP.
 */
export async function uncountLoginRequestForEmail(id: string): Promise<void> {
  await db.update(loginRequests).set({ email: "" }).where(eq(loginRequests.id, id));
}
