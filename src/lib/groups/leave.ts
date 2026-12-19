import type { GroupRole } from "./access";

/** Why a member may not leave a group. */
export type LeaveRefusal = "creator";

export type LeaveDecision = { allowed: true } | { allowed: false; reason: LeaveRefusal };

/** The member asking to leave, as `requireMembership` found them. */
export type Leaver = { group: { id: string }; user: { id: string }; role: GroupRole };

/**
 * The one place that decides whether a member may leave a group. The group page, the leave
 * confirm page and the `leaveGroup` action all ask here.
 *
 * - The creator cannot leave: the group would have no one left who can revoke the link or remove
 *   members.
 * - Everyone else may leave.
 *
 * Balances arrive later: the "settle up before leaving" rule (leaving with a balance other than
 * zero is refused) goes here, as one more refusal reason. That is why this is async and gets the
 * group and the user.
 */
export async function canLeaveGroup({ role }: Leaver): Promise<LeaveDecision> {
  if (role === "creator") return { allowed: false, reason: "creator" };
  return { allowed: true };
}

/**
 * Whether `remover` may remove `targetUserId` from a group: only the creator, and never themselves
 * (the creator cannot leave either). The target must also be a member; the query checks that.
 */
export function canRemoveMember(remover: Leaver, targetUserId: string): boolean {
  return remover.role === "creator" && remover.user.id !== targetUserId;
}
