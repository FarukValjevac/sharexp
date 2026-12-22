// Creates an example group in the local database (src/db/example-group.ts).
// @next/env is CommonJS without detectable named exports, so ESM needs the default import.
import nextEnv from "@next/env";
import { EXAMPLE_EMAILS, seedExampleGroup, seedRefusal } from "../src/db/example-group";
import { loadAppEnv } from "../src/db/load-env";
import { appUrl, localMailCatcherUrl } from "../src/lib/mail-config";

// Same env files as `next dev` (.env.development*, .env.local, .env).
loadAppEnv(nextEnv.loadEnvConfig);

try {
  // Imported after the env is loaded, because the client reads DATABASE_URL on import.
  const { db } = await import("../src/db/client");
  // The driver's own list: `?host=` in the URL and PGHOST count too. It has not connected yet.
  const refusal = seedRefusal(process.env.NODE_ENV, db.$client.options.host);
  if (refusal) {
    console.error(`Seed refused, nothing written: ${refusal}. It is for local development only.`);
    process.exitCode = 1;
  } else {
    // Read before anything is written, because it throws when APP_URL is malformed.
    const app = appUrl();
    const created = await seedExampleGroup(db);
    const catcher = localMailCatcherUrl();
    console.log(
      created
        ? "Seed done: example group created."
        : "Seed done: the example group was created before, nothing added or changed.",
    );
    console.log(
      `To look at it, sign in at ${app}/sign-in as ${EXAMPLE_EMAILS[0]}. ` +
        `The link arrives in the local mail catcher${catcher ? `: ${catcher}` : " (SMTP_URL must point to it)."}`,
    );
  }
} catch (error) {
  console.error(
    "Seed failed. Is the database up and migrated? Run `npm run db:up` and `npm run db:migrate`.",
    error,
  );
  process.exitCode = 1;
} finally {
  // The open connection pool would otherwise keep the process alive.
  process.exit();
}
