import type { MembershipActivityKind } from "@/db/schema";

/** A `membership_activity` row to write, without the group and time. */
export type MembershipEntry = {
  kind: MembershipActivityKind;
  actorId: string;
  subjectId: string | null;
};

/** `userId` joined the group (created it, or accepted an invite). */
export function joinedEntry(userId: string): MembershipEntry {
  return { kind: "joined", actorId: userId, subjectId: null };
}

/** `actorId` revoked the group's invite link. */
export function inviteRevokedEntry(actorId: string): MembershipEntry {
  return { kind: "invite_revoked", actorId, subjectId: null };
}

/**
 * `userId`'s membership ended by `actorId`: leaving when they are the same person, otherwise a
 * removal with the removed member as the subject.
 */
export function membershipEndedEntry(actorId: string, userId: string): MembershipEntry {
  return actorId === userId
    ? { kind: "left", actorId, subjectId: null }
    : { kind: "removed", actorId, subjectId: userId };
}
