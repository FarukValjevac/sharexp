import type { Page } from "@playwright/test";
import { expect, signIn, test, uniqueEmail } from "./auth";

const footerLink = (page: Page, name = "Privacy") =>
  page.getByRole("contentinfo").getByRole("link", { name });

test("the privacy page is reachable signed out and covers what is stored", async ({ page }) => {
  const response = await page.goto("/privacy");
  expect(response?.status()).toBe(200);

  await expect(page.getByRole("heading", { level: 1, name: "Privacy" })).toBeVisible();
  for (const heading of [
    "What we store",
    "Why we store it",
    "How long we keep it",
    "Export your data",
    "Delete your account",
    "Mail",
    "Exchange rates",
  ]) {
    await expect(page.getByRole("heading", { level: 2, name: heading })).toBeVisible();
  }
  const main = page.getByRole("main");
  for (const text of [
    /IP address/,
    /sign-in links/i,
    /sessions/i,
    /exchange rates/i,
    /local mail catcher/,
    /European Central Bank/,
    /\/account/,
  ]) {
    await expect(main.getByText(text).first()).toBeVisible();
  }
});

test("the footer links to the privacy page by keyboard, and the sign-in page links to it", async ({
  page,
}) => {
  await page.goto("/");
  const link = footerLink(page);
  await link.focus();
  await expect(link).toBeFocused();
  await page.keyboard.press("Enter");
  await expect(page).toHaveURL("/privacy");

  await page.goto("/sign-in");
  await page.getByRole("main").getByRole("link", { name: "How sharexp handles your data" }).click();
  await expect(page).toHaveURL("/privacy");
});

test("the footer shows on pages for signed-in users and on the 404 page", async ({ page }) => {
  await signIn(page, uniqueEmail());
  await page.goto("/groups/new");
  await expect(footerLink(page)).toBeVisible();

  const response = await page.goto("/no-such-page");
  expect(response?.status()).toBe(404);
  await expect(footerLink(page)).toBeVisible();
});

test("the privacy page is in German when German is chosen", async ({ page }) => {
  await page.goto("/privacy");
  // The switcher works only once the client has hydrated; the theme toggle shows when that is.
  await expect(page.getByRole("button", { name: "Dark mode" })).toHaveAttribute(
    "aria-pressed",
    /true|false/,
  );
  await page.getByRole("button", { name: "Switch language to Deutsch" }).click();

  await expect(page.locator("html")).toHaveAttribute("lang", "de");
  await expect(page.getByRole("heading", { level: 1, name: "Datenschutz" })).toBeVisible();
  await expect(page.getByRole("heading", { level: 2, name: "Was wir speichern" })).toBeVisible();
  await expect(
    page
      .getByRole("main")
      .getByText(/Europäischen Zentralbank/)
      .first(),
  ).toBeVisible();
  await expect(footerLink(page, "Datenschutz")).toBeVisible();
});
