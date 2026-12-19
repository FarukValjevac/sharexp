import "server-only";

import { and, asc, eq, ne } from "drizzle-orm";
import { db, type DbExecutor } from "@/db/client";
import { groupMembers, groups, users } from "@/db/schema";
import { ensureInvite } from "./invite-queries";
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

export type GroupMember = { userId: string; email: string; isCreator: boolean };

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
 * Deletes `userId`'s membership of the group, never the creator's. Returns false when there was
 * nothing to delete (not a member, or the creator). Access ends at once: every page and action
 * checks the membership row through `requireMembership`.
 */
export async function deleteMembership({ group }: GroupAccess, userId: string): Promise<boolean> {
  const deleted = await db
    .delete(groupMembers)
    .where(
      and(
        eq(groupMembers.groupId, group.id),
        eq(groupMembers.userId, userId),
        ne(groupMembers.userId, group.createdBy),
      ),
    )
    .returning({ userId: groupMembers.userId });
  return deleted.length > 0;
}

/** Creates the group with `userId` as its creator and first member, and its invite link; returns its id. */
export async function insertGroup(userId: string, input: NewGroup): Promise<string> {
  return db.transaction(async (tx) => {
    const [group] = await tx
      .insert(groups)
      .values({ name: input.name, currency: input.currency, createdBy: userId })
      .returning({ id: groups.id });
    if (!group) throw new Error("Could not create group");
    await tx.insert(groupMembers).values({ groupId: group.id, userId });
    await ensureInvite(tx, group.id);
    return group.id;
  });
}
