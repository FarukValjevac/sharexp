import "server-only";

import { and, eq, gt, isNull, lte, sql } from "drizzle-orm";
import { db } from "@/db/client";
import { groupInvites, groupMembers, groups, membershipActivity, users } from "@/db/schema";
import { expiresAt } from "@/lib/auth/tokens";
import { generateInviteToken, INVITE_TTL_MS, type InviteLookup } from "./invites";
import type { GroupAccess } from "./membership";
import { inviteRevokedEntry, joinedEntry } from "./membership-activity";

type Tx = Parameters<Parameters<typeof db.transaction>[0]>[0];

type ActiveInvite = { token: string; expiresAt: Date };

async function activeInvite(groupId: string): Promise<ActiveInvite | undefined> {
  const [row] = await db
    .select({ token: groupInvites.token, expiresAt: groupInvites.expiresAt })
    .from(groupInvites)
    .where(
      and(
        eq(groupInvites.groupId, groupId),
        isNull(groupInvites.revokedAt),
        gt(groupInvites.expiresAt, new Date()),
      ),
    )
    .limit(1);
  return row;
}

/** Adds an invite for the group unless it has an unrevoked one (the unique index keeps it to one). */
export async function ensureInvite(tx: Tx | typeof db, groupId: string): Promise<void> {
  await tx
    .insert(groupInvites)
    .values({
      groupId,
      token: generateInviteToken(),
      expiresAt: expiresAt(new Date(), INVITE_TTL_MS),
    })
    .onConflictDoNothing();
}

/**
 * The group's active invite link; creates one when the group has none or its link has expired.
 * Replacing an expired link is not a revocation by anyone, so it records no activity. Of two requests
 * at once, the second waits for the first one's row lock and then finds its new link.
 */
export async function getActiveInvite({ group }: GroupAccess): Promise<ActiveInvite> {
  const existing = await activeInvite(group.id);
  if (existing) return existing;
  await db.transaction(async (tx) => {
    await tx
      .update(groupInvites)
      .set({ revokedAt: sql`now()` })
      .where(
        and(
          eq(groupInvites.groupId, group.id),
          isNull(groupInvites.revokedAt),
          lte(groupInvites.expiresAt, new Date()),
        ),
      );
    await ensureInvite(tx, group.id);
  });
  const invite = await activeInvite(group.id);
  if (!invite) throw new Error("Could not create invite");
  return invite;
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
      expiresAt: groupInvites.expiresAt,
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
 * Returns the group id, or null when the link is unknown, revoked or expired. The invite row is locked so a
 * revoke running at the same time either happens first (and the join fails) or waits.
 */
export async function joinByInvite(token: string, userId: string): Promise<string | null> {
  return db.transaction(async (tx) => {
    const [invite] = await tx
      .select({ groupId: groupInvites.groupId })
      .from(groupInvites)
      .where(
        and(
          eq(groupInvites.token, token),
          isNull(groupInvites.revokedAt),
          gt(groupInvites.expiresAt, new Date()),
        ),
      )
      .limit(1)
      .for("share");
    if (!invite) return null;
    // Waits while this user's account is being deleted, so no group is added after its checks.
    await tx.select({ id: users.id }).from(users).where(eq(users.id, userId)).for("share");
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
