/** Sign-in link requests are counted over a sliding 15-minute window. */
export const RATE_LIMIT_WINDOW_MS = 15 * 60 * 1000;

export type RateLimits = { perEmail: number; perIp: number };

/** 5 links per email; the IP limit is generous because people share networks. */
export const LOGIN_RATE_LIMITS: RateLimits = { perEmail: 5, perIp: 30 };

export type RateLimitDecision = { allowed: true } | { allowed: false; reason: "email" | "ip" };

/**
 * Whether one more sign-in link may be sent, given how many were already requested in the window
 * for this email and from this IP.
 */
export function decideLoginRateLimit(
  recent: { email: number; ip: number },
  limits: RateLimits = LOGIN_RATE_LIMITS,
): RateLimitDecision {
  if (recent.email >= limits.perEmail) return { allowed: false, reason: "email" };
  if (recent.ip >= limits.perIp) return { allowed: false, reason: "ip" };
  return { allowed: true };
}

/** Requests at or after this instant count towards the limit. */
export function rateLimitWindowStart(now: Date, windowMs: number = RATE_LIMIT_WINDOW_MS): Date {
  return new Date(now.getTime() - windowMs);
}
