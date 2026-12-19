import "server-only";

import { inArray } from "drizzle-orm";
import { db } from "@/db/client";
import { users } from "@/db/schema";
import type { GroupAccess } from "@/lib/groups/membership";
import { type GroupMember, listMembers } from "@/lib/groups/queries";
import { type BalanceLine, balanceLines, formerWithBalance } from "./balance-lines";
import { computeBalances } from "./balances";
import { listGroupShares } from "./queries";

/** Everyone's balance in the group, computed from the stored shares (balances are never stored). */
async function groupBalanceMap(access: GroupAccess): Promise<Map<string, number>> {
  return computeBalances(await listGroupShares(access));
}

/** The signed-in member's balance in the group, in minor units; positive means they are owed. */
export async function myBalance(access: GroupAccess): Promise<number> {
  return (await groupBalanceMap(access)).get(access.user.id) ?? 0;
}

/**
 * The rows of the balances section (`balanceLines`): members in join order, then former members
 * whose balance is not zero. Takes the members if the caller already has them.
 */
export async function groupBalances(
  access: GroupAccess,
  members?: readonly GroupMember[],
): Promise<BalanceLine[]> {
  const [current, balances] = await Promise.all([
    members ?? listMembers(access),
    groupBalanceMap(access),
  ]);
  const formerIds = formerWithBalance(new Set(current.map((m) => m.userId)), balances);
  const former =
    formerIds.length === 0
      ? []
      : await db
          .select({ userId: users.id, email: users.email })
          .from(users)
          .where(inArray(users.id, formerIds));
  return balanceLines(current, balances, former);
}
