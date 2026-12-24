import "server-only";

import { and, eq, gt, isNull, sql } from "drizzle-orm";
import { db, type DbExecutor, type DbTransaction } from "@/db/client";
import { groupInvites, groupMembers, groups, membershipActivity } from "@/db/schema";
import { hashToken } from "@/lib/auth/tokens";
import { decryptInviteToken, inviteKey, newInvite } from "./invite-tokens";
import type { InviteLookup } from "./invites";
import { lockAccount } from "./lock";
import { type GroupAccess, withGroupLock } from "./membership";
import { inviteRevokedEntry, joinedEntry } from "./membership-activity";

type ActiveInvite = { token: string; expiresAt: Date };

/**
 * Only for a current member: someone removed meanwhile never sees the link that replaced theirs.
 * Undefined too when the stored token cannot be decrypted, for example after `INVITE_KEY` changed.
 */
async function activeInvite(
  { group, user }: GroupAccess,
  executor: DbExecutor = db,
): Promise<ActiveInvite | undefined> {
  const [row] = await executor
    .select({ encrypted: groupInvites.tokenEncrypted, expiresAt: groupInvites.expiresAt })
    .from(groupInvites)
    .innerJoin(
      groupMembers,
      and(eq(groupMembers.groupId, groupInvites.groupId), eq(groupMembers.userId, user.id)),
    )
    .where(
      and(
        eq(groupInvites.groupId, group.id),
        isNull(groupInvites.revokedAt),
        gt(groupInvites.expiresAt, new Date()),
      ),
    )
    .limit(1);
  const token = row && decryptInviteToken(row.encrypted, inviteKey());
  return token ? { token, expiresAt: row.expiresAt } : undefined;
}

/** Adds an invite for the group unless it has an unrevoked one (the unique index keeps it to one). */
export async function ensureInvite(tx: DbExecutor, groupId: string): Promise<void> {
  await tx
    .insert(groupInvites)
    .values({ groupId, ...newInvite() })
    .onConflictDoNothing();
}

/**
 * The group's active invite link; creates one when the group has none or its link has expired or
 * cannot be decrypted. Replacing such a link is not a revocation by anyone, so it records no activity. Runs under the
 * group's lock, so of two requests at once the second finds the first one's new link.
 */
export async function getActiveInvite(access: GroupAccess): Promise<ActiveInvite> {
  const existing = await activeInvite(access);
  if (existing) return existing;
  return withGroupLock(access, async (tx, current) => {
    const created = await activeInvite(current, tx);
    if (created) return created;
    await tx
      .update(groupInvites)
      .set({ revokedAt: sql`now()` })
      .where(and(eq(groupInvites.groupId, current.group.id), isNull(groupInvites.revokedAt)));
    await ensureInvite(tx, current.group.id);
    const invite = await activeInvite(current, tx);
    if (!invite) throw new Error("Could not create invite");
    return invite;
  });
}

/**
 * Revokes the group's active invite link, creates a new one and records the revocation by the
 * signed-in user. Runs in the caller's `withGroupLock`, after its check for the creator: without the
 * lock it would miss a link that another request is creating.
 */
export async function replaceInvite(
  tx: DbTransaction,
  { group, user }: GroupAccess,
): Promise<void> {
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
    .where(eq(groupInvites.tokenHash, hashToken(token)))
    .limit(1);
  if (!row) return undefined;
  const { memberUserId, ...invite } = row;
  return { ...invite, isMember: memberUserId !== null };
}

/**
 * Adds `userId` to the group of an active invite and records the join in the same transaction;
 * does nothing when they are a member already.
 * Returns the group id, or null when the link is unknown, revoked or expired, or the account has
 * been deleted meanwhile. The invite row is locked so a revoke running at the same time either
 * happens first (and the join fails) or waits; `lockAccount` does the same for the account. The account
 * comes first: waiting for its deletion with the invite locked could block a revoke the deletion waits for.
 */
export async function joinByInvite(token: string, userId: string): Promise<string | null> {
  return db.transaction(async (tx) => {
    if (!(await lockAccount(tx, userId))) return null;
    const [invite] = await tx
      .select({ groupId: groupInvites.groupId })
      .from(groupInvites)
      .where(
        and(
          eq(groupInvites.tokenHash, hashToken(token)),
          isNull(groupInvites.revokedAt),
          gt(groupInvites.expiresAt, new Date()),
        ),
      )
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
