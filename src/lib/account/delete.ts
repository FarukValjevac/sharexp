// "Delete my account": the rules, pure. The queries in `delete-queries.ts` apply them.

/** The user's balance in one group they are or were part of; positive means they are owed. */
export type GroupBalance = {
  groupId: string;
  name: string;
  currency: string;
  balanceMinor: number;
  isMember: boolean;
};

export type DeletionDecision =
  /** The former groups where a balance stays open, in the given order. */
  | { allowed: true; openGroups: GroupBalance[] }
  /** The current groups where the balance is not zero, in the given order. */
  | { allowed: false; groups: GroupBalance[] };

/**
 * Whether the user may delete their account: only when their balance is zero in every group they
 * are a member of (the rule for leaving a group, `canLeaveGroup`). A balance in a former group does
 * not stop it, because they cannot settle there any more: it stays in that group. Nor does being a
 * group's creator: the role passes on (`nextCreator`).
 */
export function canDeleteAccount(balances: readonly GroupBalance[]): DeletionDecision {
  const open = balances.filter((group) => group.balanceMinor !== 0);
  const blocking = open.filter((group) => group.isMember);
  return blocking.length === 0
    ? { allowed: true, openGroups: open }
    : { allowed: false, groups: blocking };
}

/**
 * Who becomes a group's creator when its creator deletes their account: the remaining member who
 * joined earliest, ties by user id; null when no one else is left (the group stays, with no
 * members).
 */
export function nextCreator(
  members: readonly { userId: string; joinedAt: Date }[],
  leavingUserId: string,
): string | null {
  const [first] = members
    .filter((member) => member.userId !== leavingUserId)
    .sort(
      (a, b) =>
        a.joinedAt.getTime() - b.joinedAt.getTime() ||
        (a.userId < b.userId ? -1 : a.userId > b.userId ? 1 : 0),
    );
  return first?.userId ?? null;
}
