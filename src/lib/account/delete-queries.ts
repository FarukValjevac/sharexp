import "server-only";

import { and, asc, eq, isNotNull, isNull, or, sql } from "drizzle-orm";
import { db, type DbExecutor } from "@/db/client";
import {
  groupMembers,
  groups,
  loginRequests,
  loginTokens,
  membershipActivity,
  sessions,
  users,
} from "@/db/schema";
import { groupBalanceMap } from "@/lib/expenses/balance-queries";
import { lockGroup } from "@/lib/groups/lock";
import { membershipEndedEntry } from "@/lib/groups/membership-activity";
import { canDeleteAccount, type DeletionDecision, type GroupBalance, nextCreator } from "./delete";

/**
 * The user's balance in every group they are or were part of, by group name. Every past member
 * has a `joined` row in `membership_activity`, so current and former groups are both found there.
 */
export async function accountGroupBalances(
  userId: string,
  executor: DbExecutor = db,
): Promise<GroupBalance[]> {
  const rows = await executor
    .selectDistinct({
      groupId: groups.id,
      name: groups.name,
      currency: groups.currency,
      isMember: sql<boolean>`${groupMembers.userId} is not null`,
    })
    .from(groups)
    .leftJoin(
      groupMembers,
      and(eq(groupMembers.groupId, groups.id), eq(groupMembers.userId, userId)),
    )
    .leftJoin(membershipActivity, eq(membershipActivity.groupId, groups.id))
    .where(
      or(
        isNotNull(groupMembers.userId),
        eq(membershipActivity.actorId, userId),
        eq(membershipActivity.subjectId, userId),
      ),
    )
    .orderBy(asc(groups.name), asc(groups.id));
  return Promise.all(
    rows.map(async (row) => ({
      ...row,
      balanceMinor:
        (await groupBalanceMap({ group: { id: row.groupId } }, executor)).get(userId) ?? 0,
    })),
  );
}

/**
 * Deletes the account of `userId`, or refuses while a balance in a current group is not zero
 * (`canDeleteAccount`). In one transaction, under the lock of each group so no balance changes and
 * no one is removed meanwhile:
 * hands each group the user created to its earliest remaining member (`nextCreator`), ends the
 * user's memberships (recorded as leaving), deletes their sessions, sign-in links and sign-in
 * requests, and removes the email (`deleted_at` set). Expenses, shares, payments and activity
 * stay, so no one's balance changes; one still open in a former group stays there.
 */
export async function deleteAccount(userId: string): Promise<DeletionDecision> {
  return db.transaction(async (tx) => {
    const [user] = await tx
      .select({ email: users.email })
      .from(users)
      .where(and(eq(users.id, userId), isNull(users.deletedAt)))
      // Not "update": that would block a request holding a group's lock from inserting rows that
      // name this user, while this waits for that lock.
      .for("no key update");
    if (!user?.email) return { allowed: true, openGroups: [] };

    const groupIds = (await accountGroupBalances(userId, tx)).map((g) => g.groupId).sort();
    for (const groupId of groupIds) await lockGroup(tx, groupId);
    const decision = canDeleteAccount(await accountGroupBalances(userId, tx));
    if (!decision.allowed) return decision;

    const memberships = await tx
      .select({ groupId: groupMembers.groupId })
      .from(groupMembers)
      .where(eq(groupMembers.userId, userId));
    const created = await tx
      .select({ id: groups.id })
      .from(groups)
      .where(eq(groups.createdBy, userId))
      .for("update");
    for (const { id } of created) {
      const members = await tx
        .select({ userId: groupMembers.userId, joinedAt: groupMembers.joinedAt })
        .from(groupMembers)
        .where(eq(groupMembers.groupId, id));
      const successor = nextCreator(members, userId);
      if (successor) await tx.update(groups).set({ createdBy: successor }).where(eq(groups.id, id));
    }
    if (memberships.length > 0) {
      await tx.delete(groupMembers).where(eq(groupMembers.userId, userId));
      await tx
        .insert(membershipActivity)
        .values(
          memberships.map(({ groupId }) => ({ groupId, ...membershipEndedEntry(userId, userId) })),
        );
    }

    await tx.delete(sessions).where(eq(sessions.userId, userId));
    await tx.delete(loginTokens).where(eq(loginTokens.email, user.email));
    await tx.delete(loginRequests).where(eq(loginRequests.email, user.email));
    await tx
      .update(users)
      .set({ email: null, deletedAt: sql`now()` })
      .where(eq(users.id, userId));
    return decision;
  });
}
