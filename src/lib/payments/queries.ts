import "server-only";

import { and, asc, desc, eq, sql } from "drizzle-orm";
import { alias } from "drizzle-orm/pg-core";
import { cache } from "react";
import { db, type DbExecutor, type DbTransaction as Tx } from "@/db/client";
import { type ExpenseActivityKind, paymentActivity, payments, users } from "@/db/schema";
import type { GroupAccess } from "@/lib/groups/membership";
import {
  assertStorablePayment,
  type BalancePayment,
  isPaymentId,
  type PaymentWrite,
} from "./records";

const sender = alias(users, "sender");
const receiver = alias(users, "receiver");

export type PaymentListItem = PaymentWrite & {
  id: string;
  currency: string;
  fromEmail: string;
  toEmail: string;
  createdAt: Date;
};

const listColumns = {
  id: payments.id,
  fromUserId: payments.fromUserId,
  toUserId: payments.toUserId,
  amountMinor: payments.amountMinor,
  currency: payments.currency,
  paidOn: payments.paidOn,
  note: payments.note,
  fromEmail: sender.email,
  toEmail: receiver.email,
  createdAt: payments.createdAt,
};

function selectPayments() {
  return db
    .select(listColumns)
    .from(payments)
    .innerJoin(sender, eq(sender.id, payments.fromUserId))
    .innerJoin(receiver, eq(receiver.id, payments.toUserId));
}

/** The group's payments, newest first (by date, then by when they were recorded), with both emails. */
export async function listPayments({ group }: GroupAccess): Promise<PaymentListItem[]> {
  return selectPayments()
    .where(eq(payments.groupId, group.id))
    .orderBy(desc(payments.paidOn), desc(payments.createdAt), desc(payments.id));
}

/**
 * One payment of the group, or null for a malformed id, an unknown payment and a payment of another
 * group alike. Cached per request, like `requireMembership`.
 */
export const getPayment = cache(async function getPayment(
  { group }: GroupAccess,
  paymentId: unknown,
): Promise<PaymentListItem | null> {
  if (!isPaymentId(paymentId)) return null;
  const [payment] = await selectPayments()
    .where(and(eq(payments.id, paymentId.toLowerCase()), eq(payments.groupId, group.id)))
    .limit(1);
  return payment ?? null;
});

type Snapshot = { fromUserId: string; toUserId: string; amountMinor: number; currency: string };

async function recordActivity(
  tx: Tx,
  access: GroupAccess,
  kind: ExpenseActivityKind,
  paymentId: string | null,
  { fromUserId, toUserId, amountMinor, currency }: Snapshot,
): Promise<void> {
  await tx.insert(paymentActivity).values({
    groupId: access.group.id,
    actorId: access.user.id,
    kind,
    paymentId,
    fromUserId,
    toUserId,
    amountMinor,
    currency,
  });
}

/**
 * Stores a validated payment in the group's currency and an "added" activity entry in one
 * transaction; returns its id. Callers check the parties first (`paymentParties`).
 */
export async function insertPayment(access: GroupAccess, input: PaymentWrite): Promise<string> {
  assertStorablePayment(input);
  return db.transaction((tx) => insertPaymentIn(tx, access, input));
}

/**
 * `insertPayment` inside a transaction the caller holds, for a caller that checks something in the
 * same transaction first (marking a suggested transfer as paid).
 */
export async function insertPaymentIn(
  tx: Tx,
  access: GroupAccess,
  input: PaymentWrite,
): Promise<string> {
  assertStorablePayment(input);
  const { group, user } = access;
  const [row] = await tx
    .insert(payments)
    .values({
      groupId: group.id,
      fromUserId: input.fromUserId,
      toUserId: input.toUserId,
      amountMinor: input.amountMinor,
      currency: group.currency,
      paidOn: input.paidOn,
      note: input.note,
      createdBy: user.id,
    })
    .returning({ id: payments.id });
  if (!row) throw new Error("Could not create payment");
  await recordActivity(tx, access, "added", row.id, { ...input, currency: group.currency });
  return row.id;
}

/**
 * Replaces a payment of the group and records an "edited" entry in one transaction. Returns false
 * (and changes nothing) when the id is malformed or names no payment of this group.
 */
export async function updatePayment(
  access: GroupAccess,
  paymentId: unknown,
  input: PaymentWrite,
): Promise<boolean> {
  assertStorablePayment(input);
  if (!isPaymentId(paymentId)) return false;
  const id = paymentId.toLowerCase();
  return db.transaction(async (tx) => {
    const [row] = await tx
      .update(payments)
      .set({
        fromUserId: input.fromUserId,
        toUserId: input.toUserId,
        amountMinor: input.amountMinor,
        paidOn: input.paidOn,
        note: input.note,
        updatedAt: sql`now()`,
      })
      .where(and(eq(payments.id, id), eq(payments.groupId, access.group.id)))
      .returning({ currency: payments.currency });
    if (!row) return false;
    await recordActivity(tx, access, "edited", id, { ...input, currency: row.currency });
    return true;
  });
}

/**
 * Deletes a payment of the group and records a "deleted" entry with its snapshot in one
 * transaction. Returns false when the id is malformed or names no payment of this group.
 */
export async function deletePayment(access: GroupAccess, paymentId: unknown): Promise<boolean> {
  if (!isPaymentId(paymentId)) return false;
  return db.transaction(async (tx) => {
    const [row] = await tx
      .delete(payments)
      .where(and(eq(payments.id, paymentId.toLowerCase()), eq(payments.groupId, access.group.id)))
      .returning({
        fromUserId: payments.fromUserId,
        toUserId: payments.toUserId,
        amountMinor: payments.amountMinor,
        currency: payments.currency,
      });
    if (!row) return false;
    await recordActivity(tx, access, "deleted", null, row);
    return true;
  });
}

export type PaymentActivityEntry = Snapshot & {
  id: string;
  kind: ExpenseActivityKind;
  actorId: string;
  actorEmail: string;
  /** Null once the payment was deleted. */
  paymentId: string | null;
  fromEmail: string;
  toEmail: string;
  createdAt: Date;
};

/** The group's latest payment activity entries, newest first, with the emails of everyone named. */
export async function listPaymentActivity(
  { group }: GroupAccess,
  limit = 20,
): Promise<PaymentActivityEntry[]> {
  return db
    .select({
      id: paymentActivity.id,
      kind: paymentActivity.kind,
      actorId: paymentActivity.actorId,
      actorEmail: users.email,
      paymentId: paymentActivity.paymentId,
      fromUserId: paymentActivity.fromUserId,
      toUserId: paymentActivity.toUserId,
      fromEmail: sender.email,
      toEmail: receiver.email,
      amountMinor: paymentActivity.amountMinor,
      currency: paymentActivity.currency,
      createdAt: paymentActivity.createdAt,
    })
    .from(paymentActivity)
    .innerJoin(users, eq(users.id, paymentActivity.actorId))
    .innerJoin(sender, eq(sender.id, paymentActivity.fromUserId))
    .innerJoin(receiver, eq(receiver.id, paymentActivity.toUserId))
    .where(eq(paymentActivity.groupId, group.id))
    .orderBy(desc(paymentActivity.createdAt), desc(paymentActivity.id))
    .limit(limit);
}

/**
 * Every payment of the group as balances need it, oldest first. Runs on `executor` (default: the
 * pool).
 */
export async function listGroupPayments(
  { group }: GroupAccess,
  executor: DbExecutor = db,
): Promise<BalancePayment[]> {
  return executor
    .select({
      fromUserId: payments.fromUserId,
      toUserId: payments.toUserId,
      amountMinor: payments.amountMinor,
    })
    .from(payments)
    .where(eq(payments.groupId, group.id))
    .orderBy(asc(payments.createdAt), asc(payments.id));
}
