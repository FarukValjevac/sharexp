import { describe, expect, it } from "vitest";
import { decideLoginRateLimit, LOGIN_RATE_LIMITS, rateLimitWindowStart } from "./rate-limit";

describe("decideLoginRateLimit", () => {
  it("uses 5 per email and 30 per IP by default", () => {
    expect(LOGIN_RATE_LIMITS).toEqual({ perEmail: 5, perIp: 30 });
  });

  it("allows a first request", () => {
    expect(decideLoginRateLimit({ email: 0, ip: 0 })).toEqual({ allowed: true });
  });

  it("allows the fifth request for an email and refuses the sixth", () => {
    expect(decideLoginRateLimit({ email: 4, ip: 4 })).toEqual({ allowed: true });
    expect(decideLoginRateLimit({ email: 5, ip: 5 })).toEqual({ allowed: false, reason: "email" });
  });

  it("allows the 30th request from an IP and refuses the 31st", () => {
    expect(decideLoginRateLimit({ email: 0, ip: 29 })).toEqual({ allowed: true });
    expect(decideLoginRateLimit({ email: 0, ip: 30 })).toEqual({ allowed: false, reason: "ip" });
  });

  it("applies custom limits", () => {
    expect(decideLoginRateLimit({ email: 1, ip: 0 }, { perEmail: 1, perIp: 10 })).toEqual({
      allowed: false,
      reason: "email",
    });
  });
});

describe("rateLimitWindowStart", () => {
  it("starts the window 15 minutes before now", () => {
    expect(rateLimitWindowStart(new Date("2026-03-01T12:00:00Z"))).toEqual(
      new Date("2026-03-01T11:45:00Z"),
    );
  });
});
