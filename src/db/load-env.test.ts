import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { loadEnvConfig, resetEnv } from "@next/env";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { loadAppEnv } from "./load-env";

describe("loadAppEnv", () => {
  let dir: string;

  beforeEach(() => {
    dir = mkdtempSync(join(tmpdir(), "sharexp-env-"));
    writeFileSync(join(dir, ".env.development"), "DATABASE_URL=postgres://dev\n");
    writeFileSync(join(dir, ".env.production"), "DATABASE_URL=postgres://prod\n");
    vi.stubEnv("DATABASE_URL", undefined);
  });

  afterEach(() => {
    resetEnv();
    vi.unstubAllEnvs();
    rmSync(dir, { recursive: true, force: true });
  });

  it("loads the development env files like `next dev` when NODE_ENV is not production", () => {
    // Vitest sets NODE_ENV=test, which makes @next/env load only .env.test*; stub the dev case.
    vi.stubEnv("NODE_ENV", "development");

    loadAppEnv(loadEnvConfig, dir);

    expect(process.env.DATABASE_URL).toBe("postgres://dev");
  });

  it("passes dev=false only when NODE_ENV is production", () => {
    const load = vi.fn();

    vi.stubEnv("NODE_ENV", "production");
    loadAppEnv(load, dir);
    vi.stubEnv("NODE_ENV", "");
    loadAppEnv(load, dir);

    expect(load.mock.calls).toEqual([
      [dir, false],
      [dir, true],
    ]);
  });
});
