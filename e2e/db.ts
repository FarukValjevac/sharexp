import nextEnv from "@next/env";
import postgres from "postgres";
import { databaseUrl } from "../src/db/url";

// The same env files as the app under test, which is a production build.
nextEnv.loadEnvConfig(process.cwd(), false);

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
