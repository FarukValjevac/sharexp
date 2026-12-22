import "server-only";

import { and, asc, eq, ne } from "drizzle-orm";
import { db, type DbExecutor, type DbTransaction } from "@/db/client";
import { groupMembers, groups, membershipActivity, users } from "@/db/schema";
import type { UserEmail } from "@/lib/users/display";
import { ensureInvite } from "./invite-queries";
import { lockAccount } from "./lock";
import { joinedEntry, membershipEndedEntry } from "./membership-activity";
import type { NewGroup } from "./new-group";
import type { GroupAccess } from "./membership";

export type GroupSummary = { id: string; name: string; currency: string };

/** The groups `userId` is a member of, by name. */
export async function listGroupsFor(userId: string): Promise<GroupSummary[]> {
  return db
    .select({ id: groups.id, name: groups.name, currency: groups.currency })
    .from(groupMembers)
    .innerJoin(groups, eq(groups.id, groupMembers.groupId))
    .where(eq(groupMembers.userId, userId))
    .orderBy(asc(groups.name), asc(groups.createdAt));
}

export type GroupMember = { userId: string; email: UserEmail; isCreator: boolean };

/**
 * Members of a group the caller passed `requireMembership` for, in the order they joined (then by
 * user id). This is the participant order splits hand out leftover cents in. Runs on `executor`
 * (default: the pool), so a caller's transaction can read them too.
 */
export async function listMembers(
  { group }: GroupAccess,
  executor: DbExecutor = db,
): Promise<GroupMember[]> {
  const rows = await executor
    .select({ userId: users.id, email: users.email })
    .from(groupMembers)
    .innerJoin(users, eq(users.id, groupMembers.userId))
    .where(eq(groupMembers.groupId, group.id))
    .orderBy(asc(groupMembers.joinedAt), asc(users.id));
  return rows.map((row) => ({ ...row, isCreator: row.userId === group.createdBy }));
}

/** One member of a group the caller passed `requireMembership` for, or undefined. */
export async function findMember(
  { group }: GroupAccess,
  userId: string,
): Promise<GroupMember | undefined> {
  const [row] = await db
    .select({ userId: users.id, email: users.email })
    .from(groupMembers)
    .innerJoin(users, eq(users.id, groupMembers.userId))
    .where(and(eq(groupMembers.groupId, group.id), eq(groupMembers.userId, userId)))
    .limit(1);
  return row && { ...row, isCreator: row.userId === group.createdBy };
}

/**
 * Deletes `userId`'s membership of the group, never the creator's, and records it: leaving when
 * `userId` is the signed-in user, otherwise a removal by them. Runs in the caller's
 * `withGroupLock`, after its checks. Returns false when there was nothing to delete (not a member,
 * or the creator). Access ends at once: every page and action checks the membership row through
 * `requireMembership`.
 */
export async function deleteMembership(
  tx: DbTransaction,
  { group, user }: GroupAccess,
  userId: string,
): Promise<boolean> {
  const deleted = await tx
    .delete(groupMembers)
    .where(
      and(
        eq(groupMembers.groupId, group.id),
        eq(groupMembers.userId, userId),
        ne(groupMembers.userId, group.createdBy),
      ),
    )
    .returning({ userId: groupMembers.userId });
  if (deleted.length === 0) return false;
  await tx
    .insert(membershipActivity)
    .values({ groupId: group.id, ...membershipEndedEntry(user.id, userId) });
  return true;
}

/**
 * Creates the group with `userId` as its creator and first member, and its invite link; returns its
 * id, or null when the account has been deleted meanwhile.
 */
export async function insertGroup(userId: string, input: NewGroup): Promise<string | null> {
  return db.transaction(async (tx) => {
    if (!(await lockAccount(tx, userId))) return null;
    const [group] = await tx
      .insert(groups)
      .values({ name: input.name, currency: input.currency, createdBy: userId })
      .returning({ id: groups.id });
    if (!group) throw new Error("Could not create group");
    await tx.insert(groupMembers).values({ groupId: group.id, userId });
    await tx.insert(membershipActivity).values({ groupId: group.id, ...joinedEntry(userId) });
    await ensureInvite(tx, group.id);
    return group.id;
  });
}
