import { randomUUID } from "node:crypto";
import { expect, signIn, test, uniqueEmail } from "./auth";
import { createGroup } from "./groups";

test("creates a group that shows up in the list, with the creator as first member", async ({
  page,
}) => {
  const email = uniqueEmail();
  await signIn(page, email);
  await expect(page.getByText("You are not in a group yet.", { exact: false })).toBeVisible();

  const name = `Trip ${randomUUID().slice(0, 8)}`;
  const id = await createGroup(page, `  ${name}  `, "CHF");

  await expect(page).toHaveURL(`/groups/${id}`);
  await expect(page.getByText("Home currency: CHF – Swiss Franc")).toBeVisible();
  const members = page.getByRole("region", { name: "Members" }).getByRole("listitem");
  await expect(members).toHaveCount(1);
  await expect(members.first()).toContainText(email);
  await expect(members.first()).toContainText("Creator");

  await page.getByRole("link", { name: "All groups" }).click();
  const link = page.getByRole("link", { name: `${name} CHF` });
  await expect(link).toHaveAttribute("href", `/groups/${id}`);
  await link.click();
  await expect(page.getByRole("heading", { level: 1, name })).toBeVisible();
});

test("shows errors next to the fields and keeps the input", async ({ page }) => {
  await signIn(page, uniqueEmail());
  await page.goto("/groups/new");
  await expect(page.getByLabel("Home currency")).toHaveValue("EUR");

  await page.getByLabel("Name").fill("   ");
  await page.getByRole("button", { name: "Create group" }).click();
  await expect(page.getByLabel("Name")).toHaveAccessibleDescription(/^Enter a name\./);
  await expect(page.getByLabel("Name")).toHaveAttribute("aria-invalid", "true");

  const long = "a".repeat(81);
  await page.getByLabel("Name").fill(long);
  await page.getByLabel("Home currency").selectOption("JPY");
  await page.getByRole("button", { name: "Create group" }).click();
  await expect(page.getByLabel("Name")).toHaveAccessibleDescription(
    /^The name can be at most 80 characters long\./,
  );
  await expect(page.getByLabel("Name")).toHaveValue(long);
  await expect(page.getByLabel("Home currency")).toHaveValue("JPY");
  await expect(page).toHaveURL("/groups/new");
});

test("answers 404 to anyone who is not a member", async ({ page, browser, extraHTTPHeaders }) => {
  await signIn(page, uniqueEmail());
  const name = `Flat ${randomUUID().slice(0, 8)}`;
  const id = await createGroup(page, name);

  const context = await browser.newContext({ extraHTTPHeaders });
  const other = await context.newPage();
  await signIn(other, uniqueEmail());
  await expect(other.getByRole("link", { name: new RegExp(name) })).toHaveCount(0);

  for (const path of [`/groups/${id}`, `/groups/${randomUUID()}`, "/groups/not-a-uuid"]) {
    const response = await other.goto(path);
    expect(response?.status(), path).toBe(404);
    await expect(other.getByRole("heading", { level: 1, name: "Page not found" })).toBeVisible();
    await expect(other.getByText(name)).toHaveCount(0);
  }
  await context.close();
});

test("sends signed-out visitors of a group page to sign-in", async ({ page }) => {
  const id = randomUUID();
  await page.goto(`/groups/${id}`);
  await expect(page).toHaveURL(`/sign-in?next=${encodeURIComponent(`/groups/${id}`)}`);
  await page.goto("/groups/new");
  await expect(page).toHaveURL(`/sign-in?next=${encodeURIComponent("/groups/new")}`);
});

test("creates a group by keyboard", async ({ page }) => {
  const email = uniqueEmail();
  await signIn(page, email);
  await page.goto("/groups/new");

  // Header controls come first; Tab through them to the name field (bounded, so a lost focus fails).
  const nameField = page.getByLabel("Name");
  for (let i = 0; i < 10; i++) {
    await page.keyboard.press("Tab");
    if (await nameField.evaluate((el) => el === document.activeElement)) break;
  }
  await expect(nameField).toBeFocused();
  const name = `Keys ${randomUUID().slice(0, 8)}`;
  await page.keyboard.type(name);

  await page.keyboard.press("Tab");
  await expect(page.getByLabel("Home currency")).toBeFocused();
  await page.keyboard.type("USD");
  await expect(page.getByLabel("Home currency")).toHaveValue("USD");

  await page.keyboard.press("Tab");
  await expect(page.getByRole("button", { name: "Create group" })).toBeFocused();
  await page.keyboard.press("Enter");

  await expect(page.getByRole("heading", { level: 1, name })).toBeVisible();
  await expect(page.getByText("Home currency: USD – US Dollar")).toBeVisible();
  await expect(page.getByRole("region", { name: "Members" })).toContainText(email);
});
