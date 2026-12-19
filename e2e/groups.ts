import { expect, type Page } from "@playwright/test";

/** Creates a group through the form and returns its id from the URL it lands on. */
export async function createGroup(page: Page, name: string, currency?: string): Promise<string> {
  await page.goto("/");
  await page.getByRole("link", { name: "New group" }).click();
  await expect(page.getByRole("heading", { level: 1, name: "New group" })).toBeVisible();
  await page.getByLabel("Name").fill(name);
  if (currency) await page.getByLabel("Home currency").selectOption(currency);
  await page.getByRole("button", { name: "Create group" }).click();
  await expect(page.getByRole("heading", { level: 1, name: name.trim() })).toBeVisible();
  const id = new URL(page.url()).pathname.split("/").at(-1);
  expect(id).toMatch(/^[0-9a-f-]{36}$/);
  return id!;
}

/** The invite link shown on the group page that is open. */
export async function inviteLink(page: Page): Promise<string> {
  const link = await page.getByLabel("Invite link").inputValue();
  expect(link).toMatch(/\/invite\/[A-Za-z0-9_-]{43}$/);
  return link;
}
