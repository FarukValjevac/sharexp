import { isIP } from "node:net";

/** Rate-limit key for every request whose address cannot be trusted. */
export const UNTRUSTED_IP_KEY = "untrusted";

type Env = Record<string, string | undefined>;
type Headers = { get(name: string): string | null };

/** True when `TRUST_PROXY` is `1` or `true`: the app runs behind a proxy that appends to `X-Forwarded-For`. */
export function trustsProxy(env: Env = process.env): boolean {
  const value = env.TRUST_PROXY?.trim().toLowerCase();
  return value === "1" || value === "true";
}

/**
 * The client address used for the per-IP sign-in limit.
 *
 * Next.js passes a client-sent `X-Forwarded-For` through unchanged, so the header is only read when
 * `TRUST_PROXY` says a proxy sits in front. Then the rightmost entry is the address that proxy saw;
 * entries left of it come from the client and may be forged. Without a trusted proxy, or without a
 * valid address, every request shares `UNTRUSTED_IP_KEY`.
 */
export function clientIpKey(headers: Headers, env: Env = process.env): string {
  if (!trustsProxy(env)) return UNTRUSTED_IP_KEY;
  const last = headers.get("x-forwarded-for")?.split(",").at(-1)?.trim() ?? "";
  return isIP(last) ? last : UNTRUSTED_IP_KEY;
}
