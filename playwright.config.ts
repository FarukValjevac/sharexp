import path from "node:path";
import { defineConfig, devices } from "@playwright/test";
import { DEVELOPMENT_INVITE_KEY } from "./src/lib/groups/invite-tokens";

// Postgres and the mail catcher must be up before the run (`npm run db:up`); the web server below only builds and starts Next.
// E2E_PORT picks the app port. The default stays clear of `npm run dev` (3000) and other common dev ports.
const port = Number(process.env.E2E_PORT ?? 3947);
const baseURL = `http://localhost:${port}`;

export default defineConfig({
  testDir: "./e2e",
  forbidOnly: !!process.env.CI,
  retries: 0,
  reporter: process.env.CI ? [["list"], ["html", { open: "never" }]] : "list",
  use: {
    baseURL,
    // The theme follows the OS by default; pin it so the toggle starts from light.
    colorScheme: "light",
    trace: "retain-on-failure",
  },
  projects: [{ name: "chromium", use: { ...devices["Desktop Chrome"] } }],
  webServer: {
    command: `npm run build && npm run start -- -p ${port}`,
    url: baseURL,
    // Never reuse: a server already on this port may be a stale build from another branch.
    // If the port is taken the run fails; pick another with E2E_PORT.
    reuseExistingServer: false,
    timeout: 180_000,
    // Links in mails must point at this server, not at the dev server on 3000.
    // TRUST_PROXY: tests send their own X-Forwarded-For (e2e/auth.ts) to get a per-IP sign-in limit each.
    // INVITE_KEY: the same key as `npm run dev` and `db:seed`, which may share the database.
    // ECB_RATES_FILE: exchange rates come from the recorded ECB feed (2026-11-30 to 2026-12-18), never the network.
    env: {
      APP_URL: baseURL,
      TRUST_PROXY: "1",
      INVITE_KEY: DEVELOPMENT_INVITE_KEY.toString("base64"),
      ECB_RATES_FILE: path.resolve(
        import.meta.dirname,
        "src/lib/rates/fixtures/eurofxref-hist-sample.xml",
      ),
    },
  },
});
