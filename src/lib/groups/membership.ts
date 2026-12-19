import "server-only";

import { and, eq } from "drizzle-orm";
import { notFound } from "next/navigation";
import { cache } from "react";
import { db } from "@/db/client";
import { groupMembers, groups } from "@/db/schema";
import { type CurrentUser, requireUser } from "@/lib/auth/session";
import { decideMembership, type GroupRole, isGroupId } from "./access";

export type Group = {
  id: string;
  name: string;
  currency: string;
  createdBy: string;
  createdAt: Date;
};

/** Proof that `user` is a member of `group`. Only `requireMembership` creates one. */
export type GroupAccess = { user: CurrentUser; group: Group; role: GroupRole };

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
  const [row] = await db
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
  if (!row || !role) notFound();
  const group: Group = {
    id: row.id,
    name: row.name,
    currency: row.currency,
    createdBy: row.createdBy,
    createdAt: row.createdAt,
  };
  return { user, group, role };
});
