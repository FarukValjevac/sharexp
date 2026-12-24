import { execFile } from "node:child_process";
import { randomUUID } from "node:crypto";
import { expect, test } from "@playwright/test";
import postgres from "postgres";
import { databaseUrl } from "../src/db/url";
import { hashToken } from "../src/lib/auth/tokens";
import { decryptInviteToken, DEVELOPMENT_INVITE_KEY } from "../src/lib/groups/invite-tokens";
import { connect } from "./db";

// `npm run db:seed` against a database of its own, so the app's database gets no example group.

const name = `seed_${randomUUID().replaceAll("-", "")}`;
const url = new URL(databaseUrl());
url.pathname = `/${name}`;

/** Runs an npm script on that database and returns its exit code and output. */
function run(script: string, env: Record<string, string> = {}) {
  return new Promise<{ code: number | string; output: string }>((resolve) => {
    execFile(
      "npm",
      ["run", script],
      {
        env: {
          ...process.env,
          NODE_ENV: "development",
          DATABASE_URL: url.href,
          INVITE_KEY: "",
          ...env,
        },
      },
      (error, stdout, stderr) =>
        resolve({ code: error ? (error.code ?? "killed") : 0, output: stdout + stderr }),
    );
  });
}

const TABLES = [
  "users",
  "groups",
  "group_members",
  "group_invites",
  "expenses",
  "expense_shares",
  "payments",
  "expense_activity",
  "payment_activity",
  "membership_activity",
];

/** Every row of every table the seed writes to. */
async function contents(sql: postgres.Sql) {
  const tables: Record<string, unknown[]> = {};
  for (const table of TABLES) {
    tables[table] = [...(await sql`select t::text as row from ${sql(table)} t order by 1`)];
  }
  return tables;
}

const counts = (tables: Record<string, unknown[]>) =>
  Object.fromEntries(Object.entries(tables).map(([table, rows]) => [table, rows.length]));

test("the seed creates one example group, once, and only in a local development database", async () => {
  test.setTimeout(120_000);
  const admin = connect();
  await admin`create database ${admin(name)}`;
  const sql = postgres(url.href, { max: 1 });
  try {
    expect(await run("db:migrate")).toMatchObject({ code: 0 });
    const empty = await contents(sql);

    const refusedEnvs: Record<string, string>[] = [
      { NODE_ENV: "production" },
      { DATABASE_URL: `${url.href}?host=db.invalid` },
    ];
    for (const env of refusedEnvs) {
      const refused = await run("db:seed", env);
      expect(refused.code).toBe(1);
      expect(refused.output).toContain("Seed refused, nothing written");
    }
    expect((await run("db:seed", { APP_URL: "localhost:3000" })).code).toBe(1);
    expect(await contents(sql)).toEqual(empty);

    // A failure at the last insert takes everything before it back.
    await sql`create function fail() returns trigger language plpgsql as
      $$ begin raise exception 'stopped halfway'; end $$`;
    await sql`create trigger fail before insert on payment_activity execute function fail()`;
    const failed = await run("db:seed");
    expect(failed.code).toBe(1);
    expect(failed.output).toContain("stopped halfway");
    expect(await contents(sql)).toEqual(empty);
    await sql`drop trigger fail on payment_activity`;
    await sql`drop function fail`;

    // Someone who signed in before as one of the example people keeps their account.
    const [ben] = await sql`insert into users (email) values ('ben@example.test') returning *`;
    const both = await Promise.all([run("db:seed"), run("db:seed")]);
    expect(both.map((result) => result.code)).toEqual([0, 0]);
    expect(both.filter(({ output }) => output.includes("example group created"))).toHaveLength(1);
    expect(both.filter(({ output }) => output.includes("nothing added"))).toHaveLength(1);
    expect(both[0]!.output).toContain("anna@example.test");
    expect([...(await sql`select * from users where email = 'ben@example.test'`)]).toEqual([ben]);
    expect(counts(await contents(sql))).toEqual({
      users: 3,
      groups: 1,
      group_members: 3,
      group_invites: 1,
      expenses: 6,
      expense_shares: 17,
      payments: 1,
      expense_activity: 6,
      payment_activity: 1,
      membership_activity: 3,
    });

    // The app can show the example group's link: the script encrypts with the key the app has.
    const [invite] = await sql`select token_hash, token_encrypted from group_invites`;
    const token = decryptInviteToken(invite!.token_encrypted, DEVELOPMENT_INVITE_KEY);
    expect(hashToken(token!)).toBe(invite!.token_hash);

    // What people do in the app: rename, delete, leave, delete an account.
    await sql`update groups set name = 'Renamed'`;
    await sql`delete from expenses where description = 'Groceries'`;
    await sql`delete from payments`;
    await sql`delete from group_members where user_id = ${ben!.id}`;
    await sql`update users set email = null, deleted_at = now() where id = ${ben!.id}`;
    const edited = await contents(sql);
    const again = await run("db:seed");
    expect(again.code).toBe(0);
    expect(again.output).toContain("nothing added");
    expect(await contents(sql)).toEqual(edited);
  } finally {
    await sql.end();
    await admin`drop database ${admin(name)} with (force)`;
    await admin.end();
  }
});
