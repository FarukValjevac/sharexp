import { and, eq, isNull, sql } from "drizzle-orm";
import type { DbTransaction } from "@/db/client";
import { users } from "@/db/schema";

// First key of the two-key advisory lock; the sign-in rate limit uses 1 and 2
// (src/lib/auth/login-requests.ts).
const GROUP_LOCK = 3;

/**
 * Waits for the group's lock and holds it until the transaction ends. Everything that changes a
 * balance, ends a membership or replaces the invite link takes it before reading what it decides on.
 * Use `withGroupLock` (`membership.ts`) for a member's own request.
 */
export async function lockGroup(tx: DbTransaction, groupId: string): Promise<void> {
  await tx.execute(sql`select pg_advisory_xact_lock(${GROUP_LOCK}, hashtext(${groupId}))`);
}

/**
 * Keeps the account of `userId` from being deleted until the transaction ends, for one that adds a
 * membership. Waits for a deletion that is already running; false when the account is deleted.
 */
export async function lockAccount(tx: DbTransaction, userId: string): Promise<boolean> {
  const rows = await tx
    .select({ id: users.id })
    .from(users)
    .where(and(eq(users.id, userId), isNull(users.deletedAt)))
    .for("share");
  return rows.length > 0;
}
