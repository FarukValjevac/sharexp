// Drizzle table definitions. Change a table, then run `npm run db:generate` and commit the new migration.
import { sql } from "drizzle-orm";
import {
  char,
  check,
  index,
  pgTable,
  primaryKey,
  text,
  timestamp,
  uniqueIndex,
  uuid,
} from "drizzle-orm/pg-core";

const createdAt = () => timestamp("created_at", { withTimezone: true }).notNull().defaultNow();

/** A person who signed in at least once. The email is stored lowercased and trimmed. */
export const users = pgTable(
  "users",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    email: text("email").notNull().unique(),
    createdAt: createdAt(),
  },
  (t) => [check("users_email_lowercase", sql`${t.email} = lower(${t.email})`)],
);

/** A sign-in link sent by mail. Only the SHA-256 hash of the token is stored; a token works once. */
export const loginTokens = pgTable(
  "login_tokens",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    tokenHash: text("token_hash").notNull().unique(),
    email: text("email").notNull(),
    // Same-site relative path to open after sign-in, already checked by safeNextPath.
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

/** One row per sign-in link request, counted for the per-email and per-IP rate limits. */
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
 * An invite link to a group (`/invite/<token>`). The token is stored as is, so members can show the
 * link again; it only grants membership of this group. A group has at most one active (not revoked)
 * invite; revoking one creates the next.
 */
export const groupInvites = pgTable(
  "group_invites",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    groupId: uuid("group_id")
      .notNull()
      .references(() => groups.id, { onDelete: "cascade" }),
    token: text("token").notNull().unique(),
    createdAt: createdAt(),
    revokedAt: timestamp("revoked_at", { withTimezone: true }),
  },
  (t) => [
    uniqueIndex("group_invites_one_active_idx")
      .on(t.groupId)
      .where(sql`${t.revokedAt} is null`),
    index("group_invites_group_id_idx").on(t.groupId),
  ],
);
