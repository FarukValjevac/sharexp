import "server-only";

import { and, eq, inArray, isNotNull, or } from "drizzle-orm";
import { db } from "@/db/client";
import {
  expenseActivity,
  expenses,
  expenseShares,
  groupMembers,
  groups,
  membershipActivity,
  paymentActivity,
  payments,
  users,
} from "@/db/schema";
import { buildDataExport, type DataExport } from "./export";

/**
 * Everything the user's data export holds (see `buildDataExport`), read in one repeatable-read
 * transaction so the parts agree with each other.
 */
export async function exportUserData(userId: string, now: Date = new Date()): Promise<DataExport> {
  return db.transaction(
    async (tx) => {
      const [account] = await tx
        .select({ id: users.id, email: users.email, createdAt: users.createdAt })
        .from(users)
        .where(eq(users.id, userId));
      if (!account) throw new Error("Unknown user");

      const [memberships, membershipRows, expenseRows, paymentRows, expenseLog, paymentLog] =
        await Promise.all([
          tx
            .select({ groupId: groupMembers.groupId, joinedAt: groupMembers.joinedAt })
            .from(groupMembers)
            .where(eq(groupMembers.userId, userId)),
          tx
            .select({
              id: membershipActivity.id,
              groupId: membershipActivity.groupId,
              kind: membershipActivity.kind,
              actorId: membershipActivity.actorId,
              subjectId: membershipActivity.subjectId,
              createdAt: membershipActivity.createdAt,
            })
            .from(membershipActivity)
            .where(
              or(eq(membershipActivity.actorId, userId), eq(membershipActivity.subjectId, userId)),
            ),
          tx
            .select({
              id: expenses.id,
              groupId: expenses.groupId,
              description: expenses.description,
              spentOn: expenses.spentOn,
              amountMinor: expenses.amountMinor,
              currency: expenses.currency,
              originalAmountMinor: expenses.originalAmountMinor,
              originalCurrency: expenses.originalCurrency,
              rateDate: expenses.rateDate,
              fromPerEur: expenses.fromPerEur,
              toPerEur: expenses.toPerEur,
              splitMode: expenses.splitMode,
              paidBy: expenses.paidBy,
              myShareMinor: expenseShares.amountMinor,
              createdAt: expenses.createdAt,
              updatedAt: expenses.updatedAt,
            })
            .from(expenses)
            .leftJoin(
              expenseShares,
              and(eq(expenseShares.expenseId, expenses.id), eq(expenseShares.userId, userId)),
            )
            .where(or(eq(expenses.paidBy, userId), eq(expenseShares.userId, userId))),
          tx
            .select({
              id: payments.id,
              groupId: payments.groupId,
              fromUserId: payments.fromUserId,
              toUserId: payments.toUserId,
              amountMinor: payments.amountMinor,
              currency: payments.currency,
              paidOn: payments.paidOn,
              note: payments.note,
              createdAt: payments.createdAt,
              updatedAt: payments.updatedAt,
            })
            .from(payments)
            .where(or(eq(payments.fromUserId, userId), eq(payments.toUserId, userId))),
          tx
            .select({
              id: expenseActivity.id,
              groupId: expenseActivity.groupId,
              kind: expenseActivity.kind,
              expenseId: expenseActivity.expenseId,
              description: expenseActivity.description,
              amountMinor: expenseActivity.amountMinor,
              currency: expenseActivity.currency,
              createdAt: expenseActivity.createdAt,
            })
            .from(expenseActivity)
            .where(eq(expenseActivity.actorId, userId)),
          tx
            .select({
              id: paymentActivity.id,
              groupId: paymentActivity.groupId,
              kind: paymentActivity.kind,
              paymentId: paymentActivity.paymentId,
              fromUserId: paymentActivity.fromUserId,
              toUserId: paymentActivity.toUserId,
              amountMinor: paymentActivity.amountMinor,
              currency: paymentActivity.currency,
              createdAt: paymentActivity.createdAt,
            })
            .from(paymentActivity)
            .where(eq(paymentActivity.actorId, userId)),
        ]);

      const groupIds = [
        ...new Set(
          [memberships, membershipRows, expenseRows, paymentRows, expenseLog, paymentLog].flatMap(
            (rows) => rows.map((row) => row.groupId),
          ),
        ),
      ];
      const groupRows =
        groupIds.length === 0
          ? []
          : await tx
              .select({
                id: groups.id,
                name: groups.name,
                currency: groups.currency,
                createdBy: groups.createdBy,
                createdAt: groups.createdAt,
              })
              .from(groups)
              .where(inArray(groups.id, groupIds));

      const personIds = [
        ...new Set([
          ...groupRows.map((g) => g.createdBy),
          ...membershipRows.flatMap((a) => (a.subjectId ? [a.actorId, a.subjectId] : [a.actorId])),
          ...expenseRows.map((e) => e.paidBy),
          ...[...paymentRows, ...paymentLog].flatMap((p) => [p.fromUserId, p.toUserId]),
        ]),
      ];
      const deletedRows =
        personIds.length === 0
          ? []
          : await tx
              .select({ id: users.id })
              .from(users)
              .where(and(inArray(users.id, personIds), isNotNull(users.deletedAt)));

      if (account.email === null) throw new Error("Deleted account");
      return buildDataExport({
        exportedAt: now,
        account: { ...account, email: account.email },
        deletedUserIds: new Set(deletedRows.map((row) => row.id)),
        groups: groupRows,
        memberships,
        membershipActivity: membershipRows,
        expenses: expenseRows,
        payments: paymentRows,
        expenseActivity: expenseLog,
        paymentActivity: paymentLog,
      });
    },
    { isolationLevel: "repeatable read", accessMode: "read only" },
  );
}
