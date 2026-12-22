import { sql } from "drizzle-orm";
import type { DbTransaction } from "@/db/client";

// First key of the two-key advisory lock; the sign-in rate limit uses 1 and 2
// (src/lib/auth/login-requests.ts).
const GROUP_LOCK = 3;

/**
 * Waits for the group's lock and holds it until the transaction ends. Everything that changes a
 * balance or ends a membership takes it before reading what it decides on. Use `withGroupLock`
 * (`membership.ts`) for a member's own request.
 */
export async function lockGroup(tx: DbTransaction, groupId: string): Promise<void> {
  await tx.execute(sql`select pg_advisory_xact_lock(${GROUP_LOCK}, hashtext(${groupId}))`);
}
