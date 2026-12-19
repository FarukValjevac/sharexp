import { type Browser, expect, type Page } from "@playwright/test";
import { signIn, uniqueEmail } from "./auth";

/** Signs a second user in, in a browser with its own cookies, and joins them to the group. */
export async function joinedMember(
  browser: Browser,
  extraHTTPHeaders: Record<string, string> | undefined,
  link: string,
  name: string,
) {
  const context = await browser.newContext({ extraHTTPHeaders });
  const page = await context.newPage();
  const email = uniqueEmail();
  await signIn(page, email);
  await page.goto(link);
  await page.getByRole("button", { name: `Join ${name}` }).click();
  // Exact: the invite page's heading "Invitation to <name>" must not count as the group page.
  await expect(page.getByRole("heading", { level: 1, name, exact: true })).toBeVisible();
  await expect(page).toHaveURL(/\/groups\/[0-9a-f-]{36}$/);
  return { context, page, email };
}

/** Removes `email` from the group open on `page` (the creator's) through the confirm page. */
export async function removeMember(page: Page, email: string): Promise<void> {
  const groupUrl = page.url();
  await page.getByRole("link", { name: `Remove ${email}` }).click();
  await page.getByRole("button", { name: "Remove member" }).click();
  await expect(page).toHaveURL(groupUrl);
}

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

/**
 * Adds an expense through the form, starting and ending on the group page that is open. The
 * defaults split it evenly among all members, paid by the signed-in user.
 */
export async function addExpense(
  page: Page,
  { description, amount }: { description: string; amount: string },
): Promise<void> {
  const groupUrl = page.url();
  await page.getByRole("link", { name: "Add expense" }).click();
  await expect(page.getByRole("heading", { level: 1, name: "Add expense" })).toBeVisible();
  await page.getByLabel("Description").fill(description);
  await page.getByLabel(/^Amount \([A-Z]{3}\)$/).fill(amount);
  await page.getByRole("button", { name: "Add expense" }).click();
  await expect(page).toHaveURL(groupUrl);
}

/**
 * Records a payment through the form, starting and ending on the group page that is open. The
 * sender defaults to the signed-in user; people are chosen by the email shown in the lists.
 */
export async function addPayment(
  page: Page,
  { from, to, amount }: { from?: string; to: string; amount: string },
): Promise<void> {
  const groupUrl = page.url();
  await page.getByRole("link", { name: "Record payment" }).click();
  await expect(page.getByRole("heading", { level: 1, name: "Record payment" })).toBeVisible();
  if (from) await page.getByLabel("From").selectOption({ label: from });
  await page.getByLabel("To", { exact: true }).selectOption({ label: to });
  await page.getByLabel(/^Amount \([A-Z]{3}\)$/).fill(amount);
  await page.getByRole("button", { name: "Record payment" }).click();
  await expect(page).toHaveURL(groupUrl);
}

/** The invite link shown on the group page that is open. */
export async function inviteLink(page: Page): Promise<string> {
  const link = await page.getByLabel("Invite link").inputValue();
  expect(link).toMatch(/\/invite\/[A-Za-z0-9_-]{43}$/);
  return link;
}
