import { parseEmail } from "./email";
import type { RecordedLoginRequest } from "./login-requests";

/** What the sign-in form shows. `sent` is the same for known and unknown addresses. */
export type SignInRequestResult =
  { status: "sent" } | { status: "invalid" } | { status: "limited" } | { status: "limitedEmail" };

export type SignInRequestDeps = {
  recordLoginRequest(email: string, ip: string | null): Promise<RecordedLoginRequest>;
  uncountLoginRequestForEmail(id: string): Promise<void>;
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
  input: { email: unknown; next: unknown; ip: string | null },
  deps: SignInRequestDeps,
): Promise<SignInRequestResult> {
  const email = parseEmail(input.email);
  if (!email) return { status: "invalid" };
  const decision = await deps.recordLoginRequest(email, input.ip);
  if (!decision.allowed) {
    return { status: decision.reason === "email" ? "limitedEmail" : "limited" };
  }
  try {
    const token = await deps.createLoginToken(email, input.next);
    await deps.sendLink(email, verifyLink(deps.baseUrl, token));
  } catch (error) {
    await deps.uncountLoginRequestForEmail(decision.id);
    throw error;
  }
  return { status: "sent" };
}
