import "server-only";

import { and, eq } from "drizzle-orm";
import { notFound } from "next/navigation";
import { cache } from "react";
import { db, type DbExecutor, type DbTransaction } from "@/db/client";
import { groupMembers, groups } from "@/db/schema";
import { type CurrentUser, requireUser } from "@/lib/auth/session";
import { decideMembership, type GroupRole, isGroupId } from "./access";
import { lockGroup } from "./lock";

export type Group = {
  id: string;
  name: string;
  currency: string;
  createdBy: string;
  createdAt: Date;
};

/** Proof that `user` is a member of `group`. Only `requireMembership` and `withGroupLock` create one. */
export type GroupAccess = { user: CurrentUser; group: Group; role: GroupRole };

/** The group with `user`'s role in it, or null for an unknown group and one they are not a member of. */
async function findAccess(
  user: CurrentUser,
  id: string,
  executor: DbExecutor,
): Promise<GroupAccess | null> {
  const [row] = await executor
    .select({
      id: groups.id,
      name: groups.name,
      currency: groups.currency,
      createdBy: groups.createdBy,
      createdAt: groups.createdAt,
      memberUserId: groupMembers.userId,
    })
    .from(groups)
    .leftJoin(
      groupMembers,
      and(eq(groupMembers.groupId, groups.id), eq(groupMembers.userId, user.id)),
    )
    .where(eq(groups.id, id))
    .limit(1);
  const role = decideMembership(user.id, row);
  if (!row || !role) return null;
  const group: Group = {
    id: row.id,
    name: row.name,
    currency: row.currency,
    createdBy: row.createdBy,
    createdAt: row.createdAt,
  };
  return { user, group, role };
}

/**
 * The one gate for every group page, server action and route handler: loads the group for the
 * signed-in user, or answers 404 (`notFound()`) for a malformed id, an unknown group and a group
 * the user is not a member of, so outsiders cannot tell the three apart. Signed-out visitors go to
 * sign-in first. Cached per request.
 */
export const requireMembership = cache(async (groupId: unknown): Promise<GroupAccess> => {
  if (!isGroupId(groupId)) notFound();
  const id = groupId.toLowerCase();
  const user = await requireUser(`/groups/${id}`);
  const access = await findAccess(user, id, db);
  if (!access) notFound();
  return access;
});

/**
 * Runs `run` in one transaction under the group's lock, so nobody leaves and no balance changes
 * between its checks and its writes. The membership is read again under the lock: 404 when the user
 * is no longer a member. Read everything `run` decides on through `tx`.
 */
export async function withGroupLock<T>(
  { user, group }: GroupAccess,
  run: (tx: DbTransaction, access: GroupAccess) => Promise<T>,
): Promise<T> {
  return db.transaction(async (tx) => {
    await lockGroup(tx, group.id);
    const access = await findAccess(user, group.id, tx);
    if (!access) notFound();
    return run(tx, access);
  });
}
