/** Sign-in link requests are counted over a sliding 15-minute window. */
export const RATE_LIMIT_WINDOW_MS = 15 * 60 * 1000;

export type RateLimits = { perEmailAndIp: number; perEmail: number; perIp: number };

/**
 * 5 links per email and client address together, so nobody uses up someone else's; 20 per email
 * from all addresses, against mail floods; the IP limit is generous because people share networks.
 */
export const LOGIN_RATE_LIMITS: RateLimits = { perEmailAndIp: 5, perEmail: 20, perIp: 30 };

export type RateLimitDecision = { allowed: true } | { allowed: false; reason: "email" | "ip" };

/**
 * Whether one more sign-in link may be sent, given how many were already requested in the window
 * for this email from this IP, for this email from anywhere, and from this IP. `ip` is null when the
 * client address is not known (no trusted proxy, in production for local use only): then there is no
 * per-IP limit.
 *
 * Reason `email` locks nobody out: the links already mailed to that address still work, as they live
 * at least as long as the window.
 */
export function decideLoginRateLimit(
  recent: { emailAndIp: number; email: number; ip: number | null },
  limits: RateLimits = LOGIN_RATE_LIMITS,
): RateLimitDecision {
  if (recent.emailAndIp >= limits.perEmailAndIp || recent.email >= limits.perEmail) {
    return { allowed: false, reason: "email" };
  }
  if (recent.ip !== null && recent.ip >= limits.perIp) return { allowed: false, reason: "ip" };
  return { allowed: true };
}

/** Requests at or after this instant count towards the limit. */
export function rateLimitWindowStart(now: Date, windowMs: number = RATE_LIMIT_WINDOW_MS): Date {
  return new Date(now.getTime() - windowMs);
}
