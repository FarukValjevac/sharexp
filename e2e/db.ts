import nextEnv from "@next/env";
import postgres from "postgres";
import { databaseUrl } from "../src/db/url";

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
      where token = ${token} returning id`;
    if (rows.length !== 1) throw new Error("No invite with this link");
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
