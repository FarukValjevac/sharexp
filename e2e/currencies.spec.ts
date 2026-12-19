import { randomUUID } from "node:crypto";
import type { Page } from "@playwright/test";
import { expect, signIn, test, uniqueEmail } from "./auth";
import { addExpense, createGroup, inviteLink, joinedMember } from "./groups";

// Rates come from the recorded ECB feed set as ECB_RATES_FILE in playwright.config.ts
// (2026-11-30 to 2026-12-18). USD per EUR: 1.0704 on 2026-12-18, 1.082 on Friday 2026-12-11.

const expenseItem = (page: Page, description: string) =>
  page
    .getByRole("region", { name: "Expenses" })
    .getByRole("listitem")
    .filter({ hasText: description });
const balanceOf = (page: Page, email: string) =>
  page.getByRole("region", { name: "Balances" }).getByRole("listitem").filter({ hasText: email });

/** Fills the open expense form with an amount in `currency` on `date` and submits it. */
async function enterForeignExpense(
  page: Page,
  { description, amount, currency, date }: Record<string, string>,
) {
  await page.getByLabel("Description").fill(description!);
  await page.getByLabel("Currency").selectOption(currency!);
  await page.getByLabel(`Amount (${currency})`, { exact: true }).fill(amount!);
  await page.getByLabel("Date").fill(date!);
  await page.getByRole("button", { name: "Add expense" }).click();
}

test("an expense in another currency is converted at the ECB rate of its date and keeps it", async ({
  page,
  browser,
  extraHTTPHeaders,
}) => {
  const email = uniqueEmail();
  await signIn(page, email);
  const name = `Trip ${randomUUID().slice(0, 8)}`;
  await createGroup(page, name, "EUR");
  const groupUrl = page.url();
  const b = await joinedMember(browser, extraHTTPHeaders, await inviteLink(page), name);
  await page.reload();

  // The form offers the ECB currencies and starts at the home currency.
  await page.getByRole("link", { name: "Add expense" }).click();
  await expect(page.getByLabel("Currency")).toHaveValue("EUR");
  await expect(page.getByLabel("Currency").locator("option[value=USD]")).toHaveText(
    "USD – US Dollar",
  );

  // USD 100.00 at 1.0704 → €93.42, split evenly between the two members.
  await enterForeignExpense(page, {
    description: "Hotel",
    amount: "100.00",
    currency: "USD",
    date: "2026-12-18",
  });
  await expect(page).toHaveURL(groupUrl);
  const hotel = expenseItem(page, "Hotel");
  await expect(hotel).toContainText("€93.42 (USD 100.00)");
  await expect(hotel).not.toContainText("rate of");
  await expect(balanceOf(page, email)).toContainText("is owed €46.71");
  await expect(balanceOf(page, b.email)).toContainText("owes €46.71");

  // The edit form shows the amount as entered; a new description keeps the converted amount.
  await hotel.getByRole("link", { name: "Edit Hotel" }).click();
  await expect(page.getByLabel("Currency")).toHaveValue("USD");
  await expect(page.getByLabel("Amount (USD)", { exact: true })).toHaveValue("100.00");
  await page.getByLabel("Description").fill("Hotel room");
  await page.getByRole("button", { name: "Save changes" }).click();
  await expect(page).toHaveURL(groupUrl);
  await expect(expenseItem(page, "Hotel room")).toContainText("€93.42 (USD 100.00)");
  await expect(balanceOf(page, email)).toContainText("is owed €46.71");

  // A Saturday takes the Friday rate, and says so: USD 50.00 at 1.082 → €46.21.
  await page.getByRole("link", { name: "Add expense" }).click();
  await enterForeignExpense(page, {
    description: "Museum",
    amount: "50.00",
    currency: "USD",
    date: "2026-12-12",
  });
  await expect(page).toHaveURL(groupUrl);
  const museum = expenseItem(page, "Museum");
  await expect(museum).toContainText("€46.21 (USD 50.00)");
  await expect(museum).toContainText("rate of Dec 11, 2026");

  // An expense in the home currency is stored as entered, without a rate.
  await addExpense(page, { description: "Snacks", amount: "10.00" });
  const snacks = expenseItem(page, "Snacks");
  await expect(snacks).toContainText("€10.00");
  await expect(snacks).not.toContainText("(");
  await expect(snacks).not.toContainText("rate of");
  // B's shares: 46.71 + 23.10 (the payer gets the leftover cent) + 5.00.
  await expect(balanceOf(page, b.email)).toContainText("owes €74.81");
});

test("a currency without an ECB rate is refused with an announced error and nothing is saved", async ({
  page,
}) => {
  await signIn(page, uniqueEmail());
  // The ECB publishes no KWD rate, so a USD expense in a KWD group cannot be converted.
  await createGroup(page, `Gulf ${randomUUID().slice(0, 8)}`, "KWD");
  const groupUrl = page.url();
  await page.getByRole("link", { name: "Add expense" }).click();
  await expect(page.getByLabel("Currency")).toHaveValue("KWD");
  await enterForeignExpense(page, {
    description: "Taxi",
    amount: "20.00",
    currency: "USD",
    date: "2026-12-18",
  });
  const error = page.locator("#expense-currency-error");
  await expect(error).toHaveText(
    "No exchange rate for USD on 2026-12-18 is available yet. Try again later or enter the amount in KWD.",
  );
  await expect(error).toHaveAttribute("role", "alert");
  await expect(page.getByLabel("Currency")).toHaveAttribute("aria-invalid", "true");
  await expect(page.getByLabel("Currency")).toHaveValue("USD");
  await expect(page.getByLabel("Description")).toHaveValue("Taxi");

  await page.goto(groupUrl);
  await expect(page.getByRole("region", { name: "Expenses" })).toContainText("No expenses yet.");
});
