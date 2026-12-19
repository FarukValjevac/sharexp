import "server-only";

import { and, count, eq, gte, lt, sql } from "drizzle-orm";
import { db } from "@/db/client";
import { loginRequests } from "@/db/schema";
import { decideLoginRateLimit, rateLimitWindowStart, type RateLimitDecision } from "./rate-limit";

/**
 * Checks the per-email and per-IP limits for one more sign-in link and, when allowed, records the
 * request. Refused requests are not recorded, so a flood does not extend the lockout.
 *
 * Check and insert run in one transaction under advisory locks on the email and the IP, so
 * concurrent requests cannot all count the same total and pass together.
 */
export async function recordLoginRequest(
  email: string,
  ip: string,
  now: Date = new Date(),
): Promise<RateLimitDecision> {
  const since = rateLimitWindowStart(now);
  await db.delete(loginRequests).where(lt(loginRequests.createdAt, since));

  return db.transaction(async (tx) => {
    // Two-key locks: the first key (1 = email, 2 = IP) keeps the two kinds apart. Always taken in
    // the same order, so two requests cannot deadlock; released at commit or rollback.
    await tx.execute(sql`select pg_advisory_xact_lock(1, hashtext(${email}))`);
    await tx.execute(sql`select pg_advisory_xact_lock(2, hashtext(${ip}))`);

    const [byEmail] = await tx
      .select({ n: count() })
      .from(loginRequests)
      .where(and(eq(loginRequests.email, email), gte(loginRequests.createdAt, since)));
    const [byIp] = await tx
      .select({ n: count() })
      .from(loginRequests)
      .where(and(eq(loginRequests.ip, ip), gte(loginRequests.createdAt, since)));

    const decision = decideLoginRateLimit({ email: byEmail?.n ?? 0, ip: byIp?.n ?? 0 });
    if (decision.allowed) {
      await tx.insert(loginRequests).values({ email, ip, createdAt: now });
    }
    return decision;
  });
}
