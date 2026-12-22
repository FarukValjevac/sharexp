import "server-only";

import { inArray } from "drizzle-orm";
import { db, type DbExecutor } from "@/db/client";
import { users } from "@/db/schema";
import type { GroupAccess } from "@/lib/groups/membership";
import { type GroupMember, listMembers } from "@/lib/groups/queries";
import { listGroupPayments } from "@/lib/payments/queries";
import { type PaymentParty, paymentAsExpense, paymentParties } from "@/lib/payments/records";
import { type BalanceLine, balanceLines, formerWithBalance } from "./balance-lines";
import { computeBalances } from "./balances";
import { listGroupShares } from "./queries";

/**
 * Everyone's balance in the group, computed from the stored shares and payments (balances are
 * never stored). A payment raises the sender's balance and lowers the receiver's by its amount.
 */
export async function groupBalanceMap(
  access: { group: { id: string } },
  executor: DbExecutor = db,
): Promise<Map<string, number>> {
  const [expenses, payments] = await Promise.all([
    listGroupShares(access, executor),
    listGroupPayments(access, executor),
  ]);
  return computeBalances([...expenses, ...payments.map(paymentAsExpense)]);
}

/**
 * The signed-in member's balance in the group, in minor units; positive means they are owed. Runs
 * on `executor` (default: the pool).
 */
export async function myBalance(access: GroupAccess, executor: DbExecutor = db): Promise<number> {
  return (await groupBalanceMap(access, executor)).get(access.user.id) ?? 0;
}

/**
 * The rows of the balances section (`balanceLines`): members in join order, then former members
 * whose balance is not zero. Takes the members if the caller already has them, and runs on
 * `executor` (default: the pool), so a caller's transaction can read them too.
 */
export async function groupBalances(
  access: GroupAccess,
  { members, executor = db }: { members?: readonly GroupMember[]; executor?: DbExecutor } = {},
): Promise<BalanceLine[]> {
  const [current, balances] = await Promise.all([
    members ?? listMembers(access, executor),
    groupBalanceMap(access, executor),
  ]);
  const formerIds = formerWithBalance(new Set(current.map((m) => m.userId)), balances);
  const former =
    formerIds.length === 0
      ? []
      : await executor
          .select({ userId: users.id, email: users.email })
          .from(users)
          .where(inArray(users.id, formerIds));
  return balanceLines(current, balances, former);
}

/**
 * Who may send or receive a payment (`paymentParties`): current members, then former members with
 * a balance other than zero, then `keep` (the parties of a payment being edited). Runs on
 * `executor` (default: the pool).
 */
export async function listPaymentParties(
  access: GroupAccess,
  keep: readonly PaymentParty[] = [],
  executor: DbExecutor = db,
): Promise<PaymentParty[]> {
  return paymentParties(await groupBalances(access, { executor }), keep);
}
