import { randomInt, randomUUID } from "node:crypto";
import { expect, test as base, type Page } from "@playwright/test";
import { deleteMessagesFor, latestLinkFor } from "./mail";

/**
 * Playwright `test` with a random client address per test. The e2e server trusts `X-Forwarded-For`
 * (`TRUST_PROXY=1` in playwright.config.ts), so each test gets its own per-IP sign-in limit and
 * repeated runs never hit it. Specs that sign in import `test` from here.
 */
export const test = base.extend({
  extraHTTPHeaders: async ({ extraHTTPHeaders }, provide) => {
    const ip = `2001:db8::${randomInt(0x10000).toString(16)}:${randomInt(0x10000).toString(16)}`;
    await provide({ ...extraHTTPHeaders, "x-forwarded-for": ip });
  },
});

export { expect };

/** A fresh address per test, so parallel tests never read each other's mail. */
export const uniqueEmail = () => `${randomUUID()}@example.test`;

/** Asks for a sign-in link for `email` from the page that is open, and returns the link from the mail. */
export async function requestLink(page: Page, email: string): Promise<string> {
  await deleteMessagesFor(email);
  await page.getByLabel("Email").fill(email);
  await page.getByRole("button", { name: "Send sign-in link" }).click();
  await expect(page.getByRole("heading", { level: 1, name: "Check your email" })).toBeVisible();
  return latestLinkFor(email);
}

/** Signs `email` in through the sign-in form and the mailed link; ends on the page after sign-in. */
export async function signIn(page: Page, email: string): Promise<void> {
  await page.goto("/sign-in");
  await page.goto(await requestLink(page, email));
  await page.getByRole("button", { name: "Sign in" }).click();
  await expect(page.getByRole("button", { name: "Sign out" })).toBeVisible();
  await expect(page.getByText(email)).toBeVisible();
}
