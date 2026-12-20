import { expect, test, type Page } from "@playwright/test";

const html = (page: Page) => page.locator("html");

// The toggle sets aria-pressed only once the client has hydrated; before that a click does nothing.
async function openHome(page: Page) {
  await page.goto("/");
  await expect(page.getByRole("button", { name: /^(Dark mode|Dunkelmodus)$/ })).toHaveAttribute(
    "aria-pressed",
    /true|false/,
  );
}

test("home page is English by default", async ({ page }) => {
  await openHome(page);

  await expect(html(page)).toHaveAttribute("lang", "en");
  await expect(page.getByRole("heading", { level: 1, name: "sharexp" })).toBeVisible();
  await expect(page.getByText("Share expenses with your group.")).toBeVisible();
});

test("language switches to German by keyboard, persists across a reload and switches back", async ({
  page,
}) => {
  await openHome(page);

  // A full page load would drop this marker; it proves the switch happens in place.
  await page.evaluate(() => {
    (window as unknown as { __noReload?: boolean }).__noReload = true;
  });

  // The switcher is the first control in the Tab order after the logo link.
  await page.keyboard.press("Tab");
  await expect(page.getByRole("link", { name: "sharexp" })).toBeFocused();
  await page.keyboard.press("Tab");
  await expect(page.getByRole("button", { name: "Switch language to Deutsch" })).toBeFocused();
  await page.keyboard.press("Enter");

  await expect(html(page)).toHaveAttribute("lang", "de");
  await expect(page.getByText("Teile Ausgaben mit deiner Gruppe.")).toBeVisible();
  expect(new URL(page.url()).pathname).toBe("/");
  expect(
    await page.evaluate(() => (window as unknown as { __noReload?: boolean }).__noReload),
  ).toBe(true);

  await page.reload();
  await expect(html(page)).toHaveAttribute("lang", "de");
  expect(
    await page.evaluate(() => (window as unknown as { __noReload?: boolean }).__noReload),
  ).toBeUndefined();
  await expect(page.getByRole("button", { name: "Dunkelmodus" })).toHaveAttribute(
    "aria-pressed",
    /true|false/,
  );

  await page.getByRole("button", { name: "Sprache wechseln zu English" }).click();

  await expect(html(page)).toHaveAttribute("lang", "en");
  await expect(page.getByText("Share expenses with your group.")).toBeVisible();
  expect(new URL(page.url()).pathname).toBe("/");
});

test("dark mode toggles by keyboard and persists across a reload", async ({ page }) => {
  await openHome(page);
  const toggle = page.getByRole("button", { name: "Dark mode" });
  await expect(html(page)).not.toHaveClass(/\bdark\b/);
  await expect(toggle).toHaveAttribute("aria-pressed", "false");

  // The toggle comes right after the logo link and the language switcher in the Tab order.
  await page.keyboard.press("Tab");
  await page.keyboard.press("Tab");
  await expect(page.getByRole("button", { name: "Switch language to Deutsch" })).toBeFocused();
  await page.keyboard.press("Tab");
  await expect(toggle).toBeFocused();
  await page.keyboard.press("Space");

  await expect(html(page)).toHaveClass(/\bdark\b/);
  await expect(toggle).toHaveAttribute("aria-pressed", "true");

  await page.reload();
  await expect(html(page)).toHaveClass(/\bdark\b/);
  await expect(toggle).toHaveAttribute("aria-pressed", "true");
});

test("health endpoint reports app and database ok", async ({ request }) => {
  const response = await request.get("/api/health");

  expect(response.status()).toBe(200);
  expect(await response.json()).toEqual({ status: "ok", db: "ok" });
});
