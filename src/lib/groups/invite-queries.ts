import "server-only";

import { and, eq, isNull, sql } from "drizzle-orm";
import { db } from "@/db/client";
import { groupInvites, groupMembers, groups, membershipActivity } from "@/db/schema";
import { generateInviteToken, type InviteLookup } from "./invites";
import type { GroupAccess } from "./membership";
import { inviteRevokedEntry, joinedEntry } from "./membership-activity";

type Tx = Parameters<Parameters<typeof db.transaction>[0]>[0];

async function activeToken(tx: Tx | typeof db, groupId: string): Promise<string | undefined> {
  const [row] = await tx
    .select({ token: groupInvites.token })
    .from(groupInvites)
    .where(and(eq(groupInvites.groupId, groupId), isNull(groupInvites.revokedAt)))
    .limit(1);
  return row?.token;
}

/** Adds an active invite for the group unless it has one (the unique index keeps it to one). */
export async function ensureInvite(tx: Tx | typeof db, groupId: string): Promise<void> {
  await tx
    .insert(groupInvites)
    .values({ groupId, token: generateInviteToken() })
    .onConflictDoNothing();
}

/** The token of the group's active invite link; creates one for groups that have none yet. */
export async function getInviteToken({ group }: GroupAccess): Promise<string> {
  const existing = await activeToken(db, group.id);
  if (existing) return existing;
  await ensureInvite(db, group.id);
  const token = await activeToken(db, group.id);
  if (!token) throw new Error("Could not create invite");
  return token;
}

/**
 * Revokes the group's active invite link, creates a new one and records the revocation by the
 * signed-in user, all in one transaction. Callers check the creator first.
 */
export async function replaceInvite({ group, user }: GroupAccess): Promise<void> {
  await db.transaction(async (tx) => {
    const revoked = await tx
      .update(groupInvites)
      .set({ revokedAt: sql`now()` })
      .where(and(eq(groupInvites.groupId, group.id), isNull(groupInvites.revokedAt)))
      .returning({ id: groupInvites.id });
    if (revoked.length > 0) {
      await tx
        .insert(membershipActivity)
        .values({ groupId: group.id, ...inviteRevokedEntry(user.id) });
    }
    await ensureInvite(tx, group.id);
  });
}

/** The invite for a token-shaped value, and whether `userId` is already in its group. */
export async function findInvite(token: string, userId: string | null): Promise<InviteLookup> {
  const [row] = await db
    .select({
      groupId: groupInvites.groupId,
      groupName: groups.name,
      revokedAt: groupInvites.revokedAt,
      memberUserId: groupMembers.userId,
    })
    .from(groupInvites)
    .innerJoin(groups, eq(groups.id, groupInvites.groupId))
    .leftJoin(
      groupMembers,
      and(
        eq(groupMembers.groupId, groupInvites.groupId),
        // No user: match no membership row.
        userId ? eq(groupMembers.userId, userId) : sql`false`,
      ),
    )
    .where(eq(groupInvites.token, token))
    .limit(1);
  if (!row) return undefined;
  const { memberUserId, ...invite } = row;
  return { ...invite, isMember: memberUserId !== null };
}

/**
 * Adds `userId` to the group of an active invite and records the join in the same transaction;
 * does nothing when they are a member already.
 * Returns the group id, or null when the link is unknown or revoked. The invite row is locked so a
 * revoke running at the same time either happens first (and the join fails) or waits.
 */
export async function joinByInvite(token: string, userId: string): Promise<string | null> {
  return db.transaction(async (tx) => {
    const [invite] = await tx
      .select({ groupId: groupInvites.groupId })
      .from(groupInvites)
      .where(and(eq(groupInvites.token, token), isNull(groupInvites.revokedAt)))
      .limit(1)
      .for("share");
    if (!invite) return null;
    const joined = await tx
      .insert(groupMembers)
      .values({ groupId: invite.groupId, userId })
      .onConflictDoNothing()
      .returning({ userId: groupMembers.userId });
    if (joined.length > 0) {
      await tx
        .insert(membershipActivity)
        .values({ groupId: invite.groupId, ...joinedEntry(userId) });
    }
    return invite.groupId;
  });
}
