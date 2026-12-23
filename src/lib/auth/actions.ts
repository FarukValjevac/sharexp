"use server";

import { getTranslations } from "next-intl/server";
import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { sendMail } from "@/lib/mail";
import { appUrl } from "@/lib/mail-config";
import { clientIpKey } from "./client-ip";
import { recordLoginRequest, uncountLoginRequestForEmail } from "./login-requests";
import { consumeLoginToken, createLoginToken } from "./login-tokens";
import {
  createSession,
  deleteCurrentSession,
  deleteUserSessions,
  findOrCreateUser,
  requireUser,
} from "./session";
import { requestSignIn } from "./sign-in-request";
import { LOGIN_TOKEN_TTL_MS } from "./tokens";

export type SignInFormState = {
  error: "invalid" | "limited" | "limitedEmail";
  email: string;
} | null;

/** Sign-in form: mails a link and shows the same "check your email" page for every valid address. */
export async function requestSignInLink(
  _prev: SignInFormState,
  form: FormData,
): Promise<SignInFormState> {
  const email = form.get("email");
  const t = await getTranslations("SignInMail");
  const result = await requestSignIn(
    { email, next: form.get("next"), ip: clientIpKey(await headers()) },
    {
      recordLoginRequest,
      uncountLoginRequestForEmail,
      createLoginToken,
      sendLink: (to, link) =>
        sendMail({
          to,
          subject: t("subject"),
          text: t("text", { link, minutes: LOGIN_TOKEN_TTL_MS / 60_000 }),
        }),
      baseUrl: appUrl(),
    },
  );
  if (result.status === "sent") redirect("/sign-in/check-email");
  return { error: result.status, email: typeof email === "string" ? email.slice(0, 254) : "" };
}

/** The confirm button on the link's page: uses the token up and starts a session. */
export async function verifySignIn(form: FormData): Promise<void> {
  const result = await consumeLoginToken(form.get("token"));
  if (!result.ok) redirect(`/sign-in/verify?error=${result.reason}`);
  const user = await findOrCreateUser(result.email);
  // A browser holds one session: end the one it may already have before starting the new one.
  await deleteCurrentSession();
  await createSession(user.id);
  redirect(result.next ?? "/");
}

export async function signOut(): Promise<void> {
  await deleteCurrentSession();
  redirect("/");
}

/** The button on /account: ends the signed-in user's sessions on all devices, this one included. */
export async function signOutEverywhere(): Promise<void> {
  const user = await requireUser("/account");
  await deleteUserSessions(user.id);
  // The session row is gone already; this clears the cookie.
  await deleteCurrentSession();
  redirect("/sign-in");
}
