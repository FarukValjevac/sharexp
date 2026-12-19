// drizzle-kit loads this file as CommonJS, where only the named import resolves.
import { loadEnvConfig } from "@next/env";
import { defineConfig } from "drizzle-kit";
import { loadAppEnv } from "./src/db/load-env";
import { databaseUrl } from "./src/db/url";

// Same env files as `next dev` (.env.development*, .env.local, .env), so migrations hit the app's database.
loadAppEnv(loadEnvConfig);

export default defineConfig({
  dialect: "postgresql",
  schema: "./src/db/schema.ts",
  out: "./drizzle",
  dbCredentials: { url: databaseUrl() },
});
