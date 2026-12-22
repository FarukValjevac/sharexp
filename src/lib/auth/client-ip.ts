import { isIP } from "node:net";

/** Rate-limit key behind a trusted proxy for every request without a valid address. */
export const UNTRUSTED_IP_KEY = "untrusted";

type Env = Record<string, string | undefined>;
type Headers = { get(name: string): string | null };

/** True when `TRUST_PROXY` is `1` or `true`: the app runs behind a proxy that appends to `X-Forwarded-For`. */
export function trustsProxy(env: Env = process.env): boolean {
  const value = env.TRUST_PROXY?.trim().toLowerCase();
  return value === "1" || value === "true";
}

/** Throws in production unless `TRUST_PROXY` is `1`, `true`, `0` or `false`, so the operator chooses it openly. */
export function requireProxySetting(env: Env): void {
  if (env.NODE_ENV !== "production") return;
  if (/^(1|true|0|false)$/i.test(env.TRUST_PROXY?.trim() ?? "")) return;
  throw new Error(
    "TRUST_PROXY is missing or not one of 1, true, 0, false. Set it to 1 (or true) when the app runs " +
      "behind a proxy that appends the client address to X-Forwarded-For, or to 0 (or false) when there is no such proxy; then " +
      "sign-in links have no limit per client address.",
  );
}

/**
 * The client address used for the per-IP sign-in limit.
 *
 * Next.js passes a client-sent `X-Forwarded-For` through unchanged, so the header is only read when
 * `TRUST_PROXY` says a proxy sits in front. Then the rightmost entry is the address that proxy saw;
 * entries left of it come from the client and may be forged. Requests without a valid address share
 * `UNTRUSTED_IP_KEY`. Without a trusted proxy the address is unknown: null, so no per-IP limit.
 */
export function clientIpKey(headers: Headers, env: Env = process.env): string | null {
  if (!trustsProxy(env)) return null;
  const last = headers.get("x-forwarded-for")?.split(",").at(-1)?.trim() ?? "";
  return isIP(last) ? last : UNTRUSTED_IP_KEY;
}
