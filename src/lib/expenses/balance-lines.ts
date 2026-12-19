import type { UserEmail } from "@/lib/users/display";

/** A person as the balances section shows them. */
export type BalancePerson = { userId: string; email: UserEmail };

/** One row of the group's balances: positive means the group owes them, negative that they owe. */
export type BalanceLine = BalancePerson & { balanceMinor: number; isMember: boolean };

const byUserId = (a: BalancePerson, b: BalancePerson) =>
  a.userId < b.userId ? -1 : a.userId > b.userId ? 1 : 0;

/**
 * The rows of the balances section: every current member in join order (settled ones too), then
 * people who are no longer members but still have a balance other than zero, by user id. Former
 * members who are settled are left out. `formerPeople` must hold every former member with a
 * balance; one missing is a programming error.
 */
export function balanceLines(
  members: readonly BalancePerson[],
  balances: ReadonlyMap<string, number>,
  formerPeople: readonly BalancePerson[],
): BalanceLine[] {
  const memberIds = new Set(members.map((member) => member.userId));
  const emails = new Map(formerPeople.map((person) => [person.userId, person.email]));
  const current = members.map(({ userId, email }) => ({
    userId,
    email,
    balanceMinor: balances.get(userId) ?? 0,
    isMember: true,
  }));
  const former = formerWithBalance(memberIds, balances)
    .map((userId) => {
      const email = emails.get(userId);
      if (email === undefined) throw new Error("Missing a former member with a balance");
      return { userId, email };
    })
    .sort(byUserId)
    .map((person) => ({ ...person, balanceMinor: balances.get(person.userId)!, isMember: false }));
  return [...current, ...former];
}

/** The ids of people with a balance other than zero who are not among `memberIds`. */
export function formerWithBalance(
  memberIds: ReadonlySet<string>,
  balances: ReadonlyMap<string, number>,
): string[] {
  return [...balances]
    .filter(([userId, balance]) => balance !== 0 && !memberIds.has(userId))
    .map(([userId]) => userId);
}
