import "server-only";

import { and, desc, eq, type SQL, sql } from "drizzle-orm";
import { alias, type PgColumn } from "drizzle-orm/pg-core";
import { db } from "@/db/client";
import {
  type ExpenseActivityKind,
  expenseActivity,
  type MembershipActivityKind,
  membershipActivity,
  paymentActivity,
  users,
} from "@/db/schema";
import type { GroupAccess } from "@/lib/groups/membership";
import type { UserEmail } from "@/lib/users/display";
import { FEED_PAGE_SIZE, type FeedCursor, type FeedPage, feedPage } from "./feed";

const sender = alias(users, "sender");
const receiver = alias(users, "receiver");
const subject = alias(users, "subject");

type Stamp = { id: string; at: string; createdAt: Date };

export type ExpenseActivityEntry = Stamp & {
  kind: ExpenseActivityKind;
  actorId: string;
  actorEmail: UserEmail;
  /** Null once the expense was deleted. */
  expenseId: string | null;
  description: string;
  amountMinor: number;
  currency: string;
};

export type PaymentActivityEntry = Stamp & {
  kind: ExpenseActivityKind;
  actorId: string;
  actorEmail: UserEmail;
  /** Null once the payment was deleted. */
  paymentId: string | null;
  fromUserId: string;
  toUserId: string;
  fromEmail: UserEmail;
  toEmail: UserEmail;
  amountMinor: number;
  currency: string;
};

export type MembershipActivityEntry = Stamp & {
  kind: MembershipActivityKind;
  actorId: string;
  actorEmail: UserEmail;
  /** The removed member; null for every other kind. */
  subjectId: string | null;
  subjectEmail: UserEmail;
};

export type ActivityPage = FeedPage<
  ExpenseActivityEntry,
  PaymentActivityEntry,
  MembershipActivityEntry
>;

/** `created_at` in whole microseconds since the epoch, as a decimal string (exact). */
export function micros(createdAt: PgColumn): SQL<string> {
  return sql<string>`(extract(epoch from ${createdAt}) * 1000000)::bigint::text`;
}

/** The time a cursor carries, as Postgres compares it with `created_at`. */
export function cursorTime({ at }: FeedCursor): SQL {
  return sql`(timestamptz 'epoch' + ${at}::bigint * interval '1 microsecond')`;
}

/** Rows that sort after the cursor in feed order: older, or as old with a smaller id. */
function olderThan(createdAt: PgColumn, id: PgColumn, cursor: FeedCursor | null): SQL | undefined {
  if (!cursor) return undefined;
  return sql`(${createdAt}, ${id}) < (${cursorTime(cursor)}, ${cursor.id}::uuid)`;
}

/**
 * One page of the group's activity (expenses, payments and membership), newest first, starting
 * after `before` (the newest page when null). Each source is read with one row more than a page, so
 * the page knows whether older entries exist.
 */
export async function activityPage(
  { group }: GroupAccess,
  { before = null, limit = FEED_PAGE_SIZE }: { before?: FeedCursor | null; limit?: number } = {},
): Promise<ActivityPage> {
  const [expenses, payments, membership] = await Promise.all([
    db
      .select({
        id: expenseActivity.id,
        at: micros(expenseActivity.createdAt),
        createdAt: expenseActivity.createdAt,
        kind: expenseActivity.kind,
        actorId: expenseActivity.actorId,
        actorEmail: users.email,
        expenseId: expenseActivity.expenseId,
        description: expenseActivity.description,
        amountMinor: expenseActivity.amountMinor,
        currency: expenseActivity.currency,
      })
      .from(expenseActivity)
      .innerJoin(users, eq(users.id, expenseActivity.actorId))
      .where(
        and(
          eq(expenseActivity.groupId, group.id),
          olderThan(expenseActivity.createdAt, expenseActivity.id, before),
        ),
      )
      .orderBy(desc(expenseActivity.createdAt), desc(expenseActivity.id))
      .limit(limit + 1),
    db
      .select({
        id: paymentActivity.id,
        at: micros(paymentActivity.createdAt),
        createdAt: paymentActivity.createdAt,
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
      })
      .from(paymentActivity)
      .innerJoin(users, eq(users.id, paymentActivity.actorId))
      .innerJoin(sender, eq(sender.id, paymentActivity.fromUserId))
      .innerJoin(receiver, eq(receiver.id, paymentActivity.toUserId))
      .where(
        and(
          eq(paymentActivity.groupId, group.id),
          olderThan(paymentActivity.createdAt, paymentActivity.id, before),
        ),
      )
      .orderBy(desc(paymentActivity.createdAt), desc(paymentActivity.id))
      .limit(limit + 1),
    db
      .select({
        id: membershipActivity.id,
        at: micros(membershipActivity.createdAt),
        createdAt: membershipActivity.createdAt,
        kind: membershipActivity.kind,
        actorId: membershipActivity.actorId,
        actorEmail: users.email,
        subjectId: membershipActivity.subjectId,
        subjectEmail: subject.email,
      })
      .from(membershipActivity)
      .innerJoin(users, eq(users.id, membershipActivity.actorId))
      .leftJoin(subject, eq(subject.id, membershipActivity.subjectId))
      .where(
        and(
          eq(membershipActivity.groupId, group.id),
          olderThan(membershipActivity.createdAt, membershipActivity.id, before),
        ),
      )
      .orderBy(desc(membershipActivity.createdAt), desc(membershipActivity.id))
      .limit(limit + 1),
  ]);
  return feedPage({ expenses, payments, membership }, limit);
}
