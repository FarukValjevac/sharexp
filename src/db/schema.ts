// Drizzle table definitions. Change a table, then run `npm run db:generate` and commit the new migration.
import { sql } from "drizzle-orm";
import {
  char,
  check,
  date,
  foreignKey,
  index,
  integer,
  numeric,
  pgTable,
  primaryKey,
  text,
  timestamp,
  unique,
  uniqueIndex,
  uuid,
} from "drizzle-orm/pg-core";
import { SPLIT_MODES } from "@/lib/expenses/split";
import { MAX_AMOUNT_MINOR } from "@/lib/money";

const createdAt = () => timestamp("created_at", { withTimezone: true }).notNull().defaultNow();

/**
 * A person who signed in at least once. The email is stored lowercased and trimmed. A deleted
 * account keeps its row (expenses and payments refer to it) with the email removed and
 * `deleted_at` set; it is shown as "Deleted member".
 */
export const users = pgTable(
  "users",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    email: text("email").unique(),
    createdAt: createdAt(),
    deletedAt: timestamp("deleted_at", { withTimezone: true }),
  },
  (t) => [
    check("users_email_lowercase", sql`${t.email} = lower(${t.email})`),
    check("users_deleted_without_email", sql`(${t.deletedAt} is null) = (${t.email} is not null)`),
  ],
);

/** A sign-in link sent by mail. Only the SHA-256 hash of the token is stored; a token works once. */
export const loginTokens = pgTable(
  "login_tokens",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    tokenHash: text("token_hash").notNull().unique(),
    email: text("email").notNull(),
    // Same-site relative path to open after sign-in, checked by safeNextPath and encrypted with
    // INVITE_KEY, because it can be an invite link.
    next: text("next"),
    expiresAt: timestamp("expires_at", { withTimezone: true }).notNull(),
    usedAt: timestamp("used_at", { withTimezone: true }),
    createdAt: createdAt(),
  },
  (t) => [index("login_tokens_expires_at_idx").on(t.expiresAt)],
);

/** A signed-in browser. Only the SHA-256 hash of the cookie value is stored. */
export const sessions = pgTable(
  "sessions",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    tokenHash: text("token_hash").notNull().unique(),
    userId: uuid("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    expiresAt: timestamp("expires_at", { withTimezone: true }).notNull(),
    createdAt: createdAt(),
  },
  (t) => [index("sessions_user_id_idx").on(t.userId)],
);

/** One row per sign-in link request, counted for the rate limits; `email` is empty when no link was mailed. */
export const loginRequests = pgTable(
  "login_requests",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    email: text("email").notNull(),
    ip: text("ip").notNull(),
    createdAt: createdAt(),
  },
  (t) => [
    index("login_requests_email_created_at_idx").on(t.email, t.createdAt),
    index("login_requests_ip_created_at_idx").on(t.ip, t.createdAt),
    index("login_requests_created_at_idx").on(t.createdAt),
  ],
);

/** A group sharing expenses. `currency` is the ISO 4217 home currency; the creator is its first member. */
export const groups = pgTable(
  "groups",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    name: text("name").notNull(),
    currency: char("currency", { length: 3 }).notNull(),
    createdBy: uuid("created_by")
      .notNull()
      .references(() => users.id),
    createdAt: createdAt(),
  },
  (t) => [
    check("groups_name_length", sql`char_length(${t.name}) between 1 and 80`),
    check("groups_currency_code", sql`${t.currency} ~ '^[A-Z]{3}$'`),
    // The target of the foreign keys that keep expenses and payments in the group's currency.
    unique("groups_id_currency_unique").on(t.id, t.currency),
  ],
);

/** Who is in a group. A row goes when its group or its user is deleted. */
export const groupMembers = pgTable(
  "group_members",
  {
    groupId: uuid("group_id")
      .notNull()
      .references(() => groups.id, { onDelete: "cascade" }),
    userId: uuid("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    joinedAt: timestamp("joined_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    primaryKey({ columns: [t.groupId, t.userId] }),
    index("group_members_user_id_idx").on(t.userId),
  ],
);

/**
 * An invite link to a group (`/invite/<token>`). The token only grants membership of this group. It is
 * looked up by its hash and stored encrypted with `INVITE_KEY`, so members can show the link again but
 * the database alone does not reveal it. The link works until `expires_at` or until it is revoked. A
 * group has at most one row with `revoked_at` null; revoking it, or replacing it once it has expired or
 * cannot be decrypted, sets `revoked_at` and creates the next.
 */
export const groupInvites = pgTable(
  "group_invites",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    groupId: uuid("group_id")
      .notNull()
      .references(() => groups.id, { onDelete: "cascade" }),
    tokenHash: text("token_hash").notNull().unique(),
    /** Empty for links made before tokens were encrypted; those are all revoked. */
    tokenEncrypted: text("token_encrypted").notNull(),
    createdAt: createdAt(),
    expiresAt: timestamp("expires_at", { withTimezone: true }).notNull(),
    revokedAt: timestamp("revoked_at", { withTimezone: true }),
  },
  (t) => [
    uniqueIndex("group_invites_one_active_idx")
      .on(t.groupId)
      .where(sql`${t.revokedAt} is null`),
    index("group_invites_group_id_idx").on(t.groupId),
  ],
);

// Fixed values from code joined into SQL text: safe, and needed because check constraints take no
// bind parameters.
const inList = (values: readonly string[]) => sql.raw(values.map((v) => `'${v}'`).join(", "));

/**
 * An expense of a group: who paid how much for what, on which day. `amount_minor` is in minor units
 * of `currency`, the group's home currency, and is what shares and balances use. The amount as
 * entered is `original_amount_minor` in `original_currency`, converted with the two ECB rates per
 * euro `from_per_eur` and `to_per_eur` published on `rate_date` (the expense date or the last
 * earlier day with rates). They are stored so the converted amount is never recomputed. An expense
 * entered in the home currency stores the same amount, both rates 1 and `rate_date = spent_on`.
 * How it is shared is in `expense_shares`; balances are computed from both on read, never stored.
 */
export const expenses = pgTable(
  "expenses",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    groupId: uuid("group_id").notNull(),
    description: text("description").notNull(),
    amountMinor: integer("amount_minor").notNull(),
    currency: char("currency", { length: 3 }).notNull(),
    spentOn: date("spent_on", { mode: "string" }).notNull(),
    originalAmountMinor: integer("original_amount_minor").notNull(),
    originalCurrency: char("original_currency", { length: 3 }).notNull(),
    rateDate: date("rate_date", { mode: "string" }).notNull(),
    fromPerEur: numeric("from_per_eur").notNull(),
    toPerEur: numeric("to_per_eur").notNull(),
    paidBy: uuid("paid_by")
      .notNull()
      .references(() => users.id),
    splitMode: text("split_mode", { enum: SPLIT_MODES }).notNull(),
    createdBy: uuid("created_by")
      .notNull()
      .references(() => users.id),
    createdAt: createdAt(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    foreignKey({
      name: "expenses_group_currency_fk",
      columns: [t.groupId, t.currency],
      foreignColumns: [groups.id, groups.currency],
    }).onDelete("cascade"),
    check("expenses_description_length", sql`char_length(${t.description}) between 1 and 100`),
    check(
      "expenses_amount_range",
      sql`${t.amountMinor} between 1 and ${sql.raw(String(MAX_AMOUNT_MINOR))}`,
    ),
    check("expenses_currency_code", sql`${t.currency} ~ '^[A-Z]{3}$'`),
    check("expenses_split_mode", sql`${t.splitMode} in (${inList(SPLIT_MODES)})`),
    check("expenses_spent_on_range", sql`${t.spentOn} between '2000-01-01' and '2099-12-31'`),
    check(
      "expenses_original_amount_range",
      sql`${t.originalAmountMinor} between 1 and ${sql.raw(String(MAX_AMOUNT_MINOR))}`,
    ),
    check("expenses_original_currency_code", sql`${t.originalCurrency} ~ '^[A-Z]{3}$'`),
    check("expenses_rate_date_not_after_spent_on", sql`${t.rateDate} <= ${t.spentOn}`),
    check("expenses_rates_positive", sql`${t.fromPerEur} > 0 and ${t.toPerEur} > 0`),
    check(
      "expenses_home_currency_unconverted",
      sql`${t.originalCurrency} <> ${t.currency} or (${t.originalAmountMinor} = ${t.amountMinor} and ${t.fromPerEur} = 1 and ${t.toPerEur} = 1)`,
    ),
    index("expenses_group_id_spent_on_idx").on(t.groupId, t.spentOn),
    index("expenses_paid_by_idx").on(t.paidBy),
  ],
);

/**
 * One participant's part of an expense, computed when the expense is saved. `input_value` is what
 * was entered for the split mode (shares, basis points or exact minor units; null for `even`), so
 * the edit form can show it again.
 */
export const expenseShares = pgTable(
  "expense_shares",
  {
    expenseId: uuid("expense_id")
      .notNull()
      .references(() => expenses.id, { onDelete: "cascade" }),
    userId: uuid("user_id")
      .notNull()
      .references(() => users.id),
    amountMinor: integer("amount_minor").notNull(),
    inputValue: integer("input_value"),
  },
  (t) => [
    primaryKey({ columns: [t.expenseId, t.userId] }),
    check("expense_shares_amount_non_negative", sql`${t.amountMinor} >= 0`),
    check(
      "expense_shares_input_value_non_negative",
      sql`${t.inputValue} is null or ${t.inputValue} >= 0`,
    ),
    index("expense_shares_user_id_idx").on(t.userId),
  ],
);

/** What an activity entry records about an expense or a payment. */
export const recordActivityKinds = ["added", "edited", "deleted"] as const;
export type RecordActivityKind = (typeof recordActivityKinds)[number];

/**
 * Who added, edited or deleted which expense, written in the same transaction as the change. The
 * description, amount and currency are a snapshot, so an entry still reads well after the expense
 * changed or was deleted (`expense_id` is then null).
 */
export const expenseActivity = pgTable(
  "expense_activity",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    groupId: uuid("group_id")
      .notNull()
      .references(() => groups.id, { onDelete: "cascade" }),
    actorId: uuid("actor_id")
      .notNull()
      .references(() => users.id),
    kind: text("kind", { enum: recordActivityKinds }).notNull(),
    expenseId: uuid("expense_id").references(() => expenses.id, { onDelete: "set null" }),
    description: text("description").notNull(),
    amountMinor: integer("amount_minor").notNull(),
    currency: char("currency", { length: 3 }).notNull(),
    createdAt: createdAt(),
  },
  (t) => [
    check("expense_activity_kind", sql`${t.kind} in (${inList(recordActivityKinds)})`),
    index("expense_activity_group_id_created_at_idx").on(t.groupId, t.createdAt),
    index("expense_activity_expense_id_idx").on(t.expenseId),
  ],
);

/**
 * Money one person gave another to settle up, in minor units of `currency` (the group's). In
 * balances it counts like an expense paid by `from_user_id` and owed entirely by `to_user_id`.
 */
export const payments = pgTable(
  "payments",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    groupId: uuid("group_id").notNull(),
    fromUserId: uuid("from_user_id")
      .notNull()
      .references(() => users.id),
    toUserId: uuid("to_user_id")
      .notNull()
      .references(() => users.id),
    amountMinor: integer("amount_minor").notNull(),
    currency: char("currency", { length: 3 }).notNull(),
    paidOn: date("paid_on", { mode: "string" }).notNull(),
    note: text("note"),
    createdBy: uuid("created_by")
      .notNull()
      .references(() => users.id),
    createdAt: createdAt(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    foreignKey({
      name: "payments_group_currency_fk",
      columns: [t.groupId, t.currency],
      foreignColumns: [groups.id, groups.currency],
    }).onDelete("cascade"),
    check("payments_parties_differ", sql`${t.fromUserId} <> ${t.toUserId}`),
    check(
      "payments_amount_range",
      sql`${t.amountMinor} between 1 and ${sql.raw(String(MAX_AMOUNT_MINOR))}`,
    ),
    check("payments_currency_code", sql`${t.currency} ~ '^[A-Z]{3}$'`),
    check("payments_paid_on_range", sql`${t.paidOn} between '2000-01-01' and '2099-12-31'`),
    check("payments_note_length", sql`${t.note} is null or char_length(${t.note}) <= 200`),
    index("payments_group_id_paid_on_idx").on(t.groupId, t.paidOn),
    index("payments_from_user_id_idx").on(t.fromUserId),
    index("payments_to_user_id_idx").on(t.toUserId),
  ],
);

/**
 * Who added, edited or deleted which payment, written in the same transaction as the change. The
 * parties, amount and currency are a snapshot (`payment_id` is null once the payment is deleted).
 */
export const paymentActivity = pgTable(
  "payment_activity",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    groupId: uuid("group_id")
      .notNull()
      .references(() => groups.id, { onDelete: "cascade" }),
    actorId: uuid("actor_id")
      .notNull()
      .references(() => users.id),
    kind: text("kind", { enum: recordActivityKinds }).notNull(),
    paymentId: uuid("payment_id").references(() => payments.id, { onDelete: "set null" }),
    fromUserId: uuid("from_user_id")
      .notNull()
      .references(() => users.id),
    toUserId: uuid("to_user_id")
      .notNull()
      .references(() => users.id),
    amountMinor: integer("amount_minor").notNull(),
    currency: char("currency", { length: 3 }).notNull(),
    createdAt: createdAt(),
  },
  (t) => [
    check("payment_activity_kind", sql`${t.kind} in (${inList(recordActivityKinds)})`),
    index("payment_activity_group_id_created_at_idx").on(t.groupId, t.createdAt),
    index("payment_activity_payment_id_idx").on(t.paymentId),
  ],
);

/** What a membership activity entry records. */
export const membershipActivityKinds = ["joined", "left", "removed", "invite_revoked"] as const;
export type MembershipActivityKind = (typeof membershipActivityKinds)[number];

/**
 * Who joined, left or was removed from a group, and who revoked its invite link, written in the same
 * transaction as the change. `actor_id` did it; `subject_id` is the removed member (null otherwise).
 * Entries before this table existed were backfilled as `joined` at each member's `joined_at`.
 */
export const membershipActivity = pgTable(
  "membership_activity",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    groupId: uuid("group_id")
      .notNull()
      .references(() => groups.id, { onDelete: "cascade" }),
    kind: text("kind", { enum: membershipActivityKinds }).notNull(),
    actorId: uuid("actor_id")
      .notNull()
      .references(() => users.id),
    subjectId: uuid("subject_id").references(() => users.id),
    createdAt: createdAt(),
  },
  (t) => [
    check("membership_activity_kind", sql`${t.kind} in (${inList(membershipActivityKinds)})`),
    check(
      "membership_activity_subject",
      sql`(${t.kind} = 'removed') = (${t.subjectId} is not null)`,
    ),
    index("membership_activity_group_id_created_at_idx").on(t.groupId, t.createdAt),
  ],
);

/**
 * ECB reference rates fetched so far: units of `currency` per 1 EUR on `rate_date`, as the decimal
 * the ECB published. A cache, filled on demand by `src/lib/rates/queries.ts`; EUR itself has no row.
 * Rows are only ever added, so a stored expense keeps explaining its conversion.
 */
export const exchangeRates = pgTable(
  "exchange_rates",
  {
    rateDate: date("rate_date", { mode: "string" }).notNull(),
    currency: char("currency", { length: 3 }).notNull(),
    perEur: numeric("per_eur").notNull(),
  },
  (t) => [
    primaryKey({ columns: [t.rateDate, t.currency] }),
    check("exchange_rates_currency_code", sql`${t.currency} ~ '^[A-Z]{3}$'`),
    check("exchange_rates_per_eur_positive", sql`${t.perEur} > 0`),
  ],
);
