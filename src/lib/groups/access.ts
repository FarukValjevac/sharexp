import { z } from "zod";

export type GroupRole = "creator" | "member";

/** What the membership query found for one group id and the signed-in user. */
export type MembershipLookup =
  | { createdBy: string; memberUserId: string | null }
  // No group with this id.
  | undefined;

const groupIdSchema = z.uuid();

/** True for a well-formed group id. Anything else is treated as an unknown group. */
export function isGroupId(value: unknown): value is string {
  return groupIdSchema.safeParse(value).success;
}

/**
 * The user's role in the group, or null when they may not see it: unknown group, or not a member.
 * Membership rows decide; being the creator alone grants nothing.
 */
export function decideMembership(userId: string, lookup: MembershipLookup): GroupRole | null {
  if (!lookup || lookup.memberUserId !== userId) return null;
  return lookup.createdBy === userId ? "creator" : "member";
}
