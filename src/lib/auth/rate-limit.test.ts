import { describe, expect, it } from "vitest";
import {
  decideLoginRateLimit,
  LOGIN_RATE_LIMITS,
  RATE_LIMIT_WINDOW_MS,
  rateLimitWindowStart,
} from "./rate-limit";
import { LOGIN_TOKEN_TTL_MS } from "./tokens";

const allowed = { allowed: true };
const refused = (reason: "email" | "ip") => ({ allowed: false, reason });

describe("decideLoginRateLimit", () => {
  it("uses 5 per email and IP, 20 per email and 30 per IP by default", () => {
    expect(LOGIN_RATE_LIMITS).toEqual({ perEmailAndIp: 5, perEmail: 20, perIp: 30 });
  });

  it("allows a first request", () => {
    expect(decideLoginRateLimit({ emailAndIp: 0, email: 0, ip: 0 })).toEqual(allowed);
  });

  it("allows the fifth request for an email from one IP and refuses the sixth", () => {
    expect(decideLoginRateLimit({ emailAndIp: 4, email: 4, ip: 4 })).toEqual(allowed);
    expect(decideLoginRateLimit({ emailAndIp: 5, email: 5, ip: 5 })).toEqual(refused("email"));
  });

  it("allows a request after another IP used up its five for the same email", () => {
    expect(decideLoginRateLimit({ emailAndIp: 0, email: 5, ip: 0 })).toEqual(allowed);
  });

  it("allows the 20th request for an email from all IPs together and refuses the 21st", () => {
    expect(decideLoginRateLimit({ emailAndIp: 0, email: 19, ip: 0 })).toEqual(allowed);
    expect(decideLoginRateLimit({ emailAndIp: 0, email: 20, ip: 0 })).toEqual(refused("email"));
  });

  it("allows the 30th request from an IP and refuses the 31st", () => {
    expect(decideLoginRateLimit({ emailAndIp: 0, email: 0, ip: 29 })).toEqual(allowed);
    expect(decideLoginRateLimit({ emailAndIp: 0, email: 0, ip: 30 })).toEqual(refused("ip"));
  });

  it("keeps the email limits when the IP is not known", () => {
    expect(decideLoginRateLimit({ emailAndIp: 4, email: 19, ip: null })).toEqual(allowed);
    expect(decideLoginRateLimit({ emailAndIp: 5, email: 5, ip: null })).toEqual(refused("email"));
    expect(decideLoginRateLimit({ emailAndIp: 0, email: 20, ip: null })).toEqual(refused("email"));
  });

  it("applies custom limits", () => {
    expect(
      decideLoginRateLimit(
        { emailAndIp: 0, email: 1, ip: 0 },
        { perEmailAndIp: 5, perEmail: 1, perIp: 10 },
      ),
    ).toEqual(refused("email"));
  });
});

describe("the window", () => {
  it("starts 15 minutes before now", () => {
    expect(rateLimitWindowStart(new Date("2026-03-01T12:00:00Z"))).toEqual(
      new Date("2026-03-01T11:45:00Z"),
    );
  });

  it("is not longer than a link lives, so whoever reaches an email limit still has a working link", () => {
    expect(LOGIN_TOKEN_TTL_MS).toBeGreaterThanOrEqual(RATE_LIMIT_WINDOW_MS);
  });
});
