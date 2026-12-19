// "Delete my account": the rules, pure. The queries in `delete-queries.ts` apply them.

/** The user's balance in one group they are or were part of; positive means they are owed. */
export type GroupBalance = {
  groupId: string;
  name: string;
  currency: string;
  balanceMinor: number;
};

export type DeletionDecision =
  | { allowed: true }
  /** The groups, current or former, where the balance is not zero, in the given order. */
  | { allowed: false; groups: GroupBalance[] };

/**
 * Whether the user may delete their account: only when their balance is zero in every group,
 * current or former (the rule for leaving a group, `canLeaveGroup`). Being a group's creator does
 * not stop it: the role passes on (`nextCreator`).
 */
export function canDeleteAccount(balances: readonly GroupBalance[]): DeletionDecision {
  const open = balances.filter((group) => group.balanceMinor !== 0);
  return open.length === 0 ? { allowed: true } : { allowed: false, groups: open };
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
