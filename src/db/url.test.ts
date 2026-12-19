import { describe, expect, it } from "vitest";
import { DEFAULT_DATABASE_URL, databaseUrl } from "./url";

describe("databaseUrl", () => {
  it("uses DATABASE_URL when it is set", () => {
    expect(databaseUrl({ DATABASE_URL: "postgres://u:p@db:5432/x" })).toBe(
      "postgres://u:p@db:5432/x",
    );
  });

  it("falls back to the local Docker Compose database on port 5433", () => {
    expect(databaseUrl({})).toBe(DEFAULT_DATABASE_URL);
    expect(DEFAULT_DATABASE_URL).toContain("localhost:5433");
  });

  it("treats an empty DATABASE_URL as unset", () => {
    expect(databaseUrl({ DATABASE_URL: "" })).toBe(DEFAULT_DATABASE_URL);
  });
});
