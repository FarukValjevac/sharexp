/** Signature of `loadEnvConfig` from `@next/env`; callers pass it in because CJS and ESM import it differently. */
type LoadEnvConfig = (dir: string, dev?: boolean) => unknown;

/**
 * Loads the same env files as `next dev` (.env.development.local, .env.local, .env.development, .env),
 * or the production ones when NODE_ENV is "production", so scripts hit the app's database.
 */
export function loadAppEnv(loadEnvConfig: LoadEnvConfig, dir: string = process.cwd()): void {
  loadEnvConfig(dir, process.env.NODE_ENV !== "production");
}
