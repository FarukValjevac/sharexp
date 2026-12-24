import nextEnv from "@next/env";
import postgres from "postgres";
import { databaseUrl } from "../src/db/url";
import { hashToken } from "../src/lib/auth/tokens";

// The same env files as the app under test, which is a production build.
nextEnv.loadEnvConfig(process.cwd(), false);

/** A connection to the database of the app under test, for writes the app itself never makes. */
export const connect = () => postgres(databaseUrl());

/** Moves the expiry of an invite link into the past, as if its 7 days were over. */
export async function expireInvite(link: string): Promise<void> {
  const token = new URL(link).pathname.split("/").at(-1)!;
  const sql = postgres(databaseUrl(), { max: 1 });
  try {
    const rows = await sql`
      update group_invites set expires_at = ${new Date(Date.now() - 1000)}
      where token_hash = ${hashToken(token)} returning id`;
    if (rows.length !== 1) throw new Error("No invite with this link");
  } finally {
    await sql.end();
  }
}

/** The `next` column of the only sign-in link requested for `email`, as stored. */
export async function storedNext(email: string): Promise<string | null> {
  const sql = postgres(databaseUrl(), { max: 1 });
  try {
    const rows = await sql<{ next: string | null }[]>`
      select next from login_tokens where email = ${email}`;
    if (rows.length !== 1) throw new Error("Not exactly one sign-in link for this email");
    return rows[0]!.next;
  } finally {
    await sql.end();
  }
}

/**
 * Adds `count` expenses named "<description> <n>" to the group, each paid and owed in full by its
 * creator. 20 share a date, of those 4 the time they were recorded, the next 4 a microsecond later.
 */
export async function insertExpenses(
  groupId: string,
  description: string,
  count: number,
): Promise<void> {
  const sql = postgres(databaseUrl(), { max: 1 });
  try {
    await sql`
      with added as (
        insert into expenses (group_id, description, amount_minor, currency, spent_on,
          original_amount_minor, original_currency, rate_date, from_per_eur, to_per_eur,
          paid_by, split_mode, created_by, created_at)
        select g.id, ${description} || ' ' || n, 1000 + n, g.currency, day,
          1000 + n, g.currency, day, 1, 1, g.created_by, 'even', g.created_by,
          now() + (n / 4) * interval '1 microsecond'
        from groups g, generate_series(1, ${count}::int) n,
          lateral (select date '2026-12-01' + (n / 20) % 18 as day) d
        where g.id = ${groupId}
        returning id, paid_by, amount_minor
      )
      insert into expense_shares (expense_id, user_id, amount_minor)
      select id, paid_by, amount_minor from added`;
  } finally {
    await sql.end();
  }
}

/** How many groups have this name, for groups that have no member left to open them. */
export async function countGroups(name: string): Promise<number> {
  const sql = postgres(databaseUrl(), { max: 1 });
  try {
    return (await sql`select 1 from groups where name = ${name}`).length;
  } finally {
    await sql.end();
  }
}

/**
 * Runs `lock` in a transaction that stays open until `release`, so requests that need the locked
 * rows stop at a known point. `waiting` counts the requests stopped behind it, directly or behind
 * one another; `query` runs in the same transaction.
 */
export async function holdLock(lock: (query: postgres.ReservedSql) => Promise<unknown>) {
  const sql = postgres(databaseUrl(), { max: 2 });
  const query = await sql.reserve();
  await query`begin`;
  await lock(query);
  const [self] = await query<{ pid: number }[]>`select pg_backend_pid() as pid`;
  return {
    query,
    async waiting(): Promise<number> {
      const rows = await sql`
        with recursive stopped(pid) as (
          select ${self!.pid}::int
          union
          select a.pid from pg_stat_activity a
          join stopped s on s.pid = any(pg_blocking_pids(a.pid))
        )
        select pid from stopped`;
      return rows.length - 1;
    },
    async release(): Promise<void> {
      await query`commit`;
      query.release();
      await sql.end();
    },
  };
}
