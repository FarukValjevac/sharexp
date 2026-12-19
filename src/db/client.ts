import { sql } from "drizzle-orm";
import { drizzle } from "drizzle-orm/postgres-js";
import postgres from "postgres";
import * as schema from "./schema";
import { databaseUrl } from "./url";

// One pool per process; dev hot reload would otherwise open a new pool on every change.
const globalForDb = globalThis as unknown as { sharexpSql?: postgres.Sql };

const client = (globalForDb.sharexpSql ??= postgres(databaseUrl(), {
  max: 10,
  connect_timeout: 3,
}));

export const db = drizzle(client, { schema });

/** An open transaction, as passed to the callback of `db.transaction`. */
export type DbTransaction = Parameters<Parameters<typeof db.transaction>[0]>[0];

/** Where a query runs: the pool, or a transaction the caller already holds. */
export type DbExecutor = typeof db | DbTransaction;

/** Runs `select 1`; rejects when Postgres is unreachable. */
export async function pingDb(): Promise<void> {
  await db.execute(sql`select 1`);
}
