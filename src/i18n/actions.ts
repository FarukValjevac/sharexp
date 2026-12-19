"use server";

import { cookies } from "next/headers";
import { isLocale, LOCALE_COOKIE } from "./locales";

const ONE_YEAR_SECONDS = 60 * 60 * 24 * 365;

/** Stores the chosen language; the server action response re-renders the page in it. */
export async function setLocale(locale: unknown): Promise<void> {
  if (!isLocale(locale)) {
    // Fixed message: the raw client value must not reach logs or the client.
    throw new Error("Unsupported locale");
  }
  (await cookies()).set(LOCALE_COOKIE, locale, {
    path: "/",
    maxAge: ONE_YEAR_SECONDS,
    sameSite: "lax",
  });
}
