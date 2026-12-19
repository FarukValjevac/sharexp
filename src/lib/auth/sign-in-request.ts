import type { RateLimitDecision } from "./rate-limit";
import { parseEmail } from "./email";

/** What the sign-in form shows. `sent` is the same for known and unknown addresses. */
export type SignInRequestResult =
  { status: "sent" } | { status: "invalid" } | { status: "limited" };

export type SignInRequestDeps = {
  recordLoginRequest(email: string, ip: string): Promise<RateLimitDecision>;
  createLoginToken(email: string, next: unknown): Promise<string>;
  sendLink(email: string, link: string): Promise<void>;
  /** Public base URL without a trailing slash (`appUrl()`). */
  baseUrl: string;
};

/** The confirm page a sign-in mail links to. */
export function verifyLink(baseUrl: string, token: string): string {
  return `${baseUrl}/sign-in/verify?token=${encodeURIComponent(token)}`;
}

/**
 * Validates the email, applies the rate limits and mails a sign-in link. It never looks up whether
 * the address has an account, so the answer cannot reveal it.
 */
export async function requestSignIn(
  input: { email: unknown; next: unknown; ip: string },
  deps: SignInRequestDeps,
): Promise<SignInRequestResult> {
  const email = parseEmail(input.email);
  if (!email) return { status: "invalid" };
  const decision = await deps.recordLoginRequest(email, input.ip);
  if (!decision.allowed) return { status: "limited" };
  const token = await deps.createLoginToken(email, input.next);
  await deps.sendLink(email, verifyLink(deps.baseUrl, token));
  return { status: "sent" };
}
