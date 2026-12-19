import type { GroupRole } from "./access";

/** Why a member may not leave a group. */
export type LeaveRefusal = "creator" | "balance";

export type LeaveDecision =
  | { allowed: true }
  | { allowed: false; reason: "creator" }
  /** `balanceMinor` is the leaver's balance: positive when they are owed, negative when they owe. */
  | { allowed: false; reason: "balance"; balanceMinor: number };

/** The member asking to leave, as `requireMembership` found them. */
export type Leaver = { group: { id: string }; user: { id: string }; role: GroupRole };

/**
 * The one place that decides whether a member may leave a group. The group page, the leave
 * confirm page and the `leaveGroup` action all ask here, with the leaver's balance in the group in
 * minor units (`myBalance`).
 *
 * - The creator cannot leave: the group would have no one left who can revoke the link or remove
 *   members. This refusal comes first.
 * - A member whose balance is not zero cannot leave: they settle up first, so no one leaves owing
 *   or being owed money.
 * - Everyone else may leave.
 */
export function canLeaveGroup({ role }: Leaver, balanceMinor: number): LeaveDecision {
  if (role === "creator") return { allowed: false, reason: "creator" };
  if (balanceMinor !== 0) return { allowed: false, reason: "balance", balanceMinor };
  return { allowed: true };
}

/**
 * Whether `remover` may remove `targetUserId` from a group: only the creator, and never themselves
 * (the creator cannot leave either). The target must also be a member; the query checks that.
 */
export function canRemoveMember(remover: Leaver, targetUserId: string): boolean {
  return remover.role === "creator" && remover.user.id !== targetUserId;
}
