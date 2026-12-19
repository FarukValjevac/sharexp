import { describe, expect, it } from "vitest";
import { healthResponse } from "./health";

describe("health check", () => {
  it("returns 200 with status ok and db ok when the database answers", async () => {
    const res = await healthResponse(async () => {});

    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ status: "ok", db: "ok" });
  });

  it("returns 503 with db error when the database is unreachable", async () => {
    const res = await healthResponse(async () => {
      throw new Error("connect ECONNREFUSED 127.0.0.1:5433");
    });

    expect(res.status).toBe(503);
    expect(await res.json()).toEqual({ status: "error", db: "error" });
  });

  it("is never cached", async () => {
    const res = await healthResponse(async () => {});

    expect(res.headers.get("cache-control")).toBe("no-store");
  });
});
