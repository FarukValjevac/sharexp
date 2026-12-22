// Seeds the local database. There is no seed data yet; it only proves the connection works.
// @next/env is CommonJS without detectable named exports, so ESM needs the default import.
import nextEnv from "@next/env";
import { loadAppEnv } from "../src/db/load-env";

// Same env files as `next dev` (.env.development*, .env.local, .env).
loadAppEnv(nextEnv.loadEnvConfig);

try {
  // Imported after the env is loaded, because the client reads DATABASE_URL on import.
  const { pingDb } = await import("../src/db/client");
  await pingDb();
  console.log("Seed done: nothing to seed yet.");
} catch (error) {
  console.error("Seed failed. Is the database up? Run `npm run db:up`.", error);
  process.exitCode = 1;
} finally {
  // The open connection pool would otherwise keep the process alive.
  process.exit();
}
