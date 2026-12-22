import { randomUUID } from "node:crypto";
import type { Page } from "@playwright/test";
import { expect, signIn, test, uniqueEmail } from "./auth";
import { insertExpenses } from "./db";
import { createGroup, inviteLink, joinedMember } from "./groups";

/** Adds an expense from the open group page with everything chosen; ends on the group page. */
async function addExpenseWith(
  page: Page,
  expense: {
    description: string;
    amount: string;
    currency: string;
    date: string;
    payer: string;
    /** Emails of people who do not share it. */
    without?: string[];
  },
): Promise<void> {
  const groupUrl = page.url();
  await page.getByRole("link", { name: "Add expense" }).click();
  await page.getByLabel("Description").fill(expense.description);
  await page.getByLabel("Currency").selectOption(expense.currency);
  await page.getByLabel(`Amount (${expense.currency})`, { exact: true }).fill(expense.amount);
  await page.getByLabel("Date").fill(expense.date);
  await page.getByLabel("Paid by").selectOption({ label: expense.payer });
  for (const email of expense.without ?? []) {
    await page.getByRole("checkbox", { name: email }).uncheck();
  }
  await page.getByRole("button", { name: "Add expense" }).click();
  await expect(page).toHaveURL(groupUrl);
}

/** The descriptions in the result list, in the order shown. */
function results(page: Page) {
  return page
    .getByRole("region", { name: "Results" })
    .getByRole("listitem")
    .locator("[data-slot=expense-description]");
}

test("filters expenses by text, people, dates and currency, and keeps them on reload", async ({
  page,
  browser,
  extraHTTPHeaders,
}) => {
  const alice = uniqueEmail();
  await signIn(page, alice);
  const name = `Search trip ${randomUUID().slice(0, 8)}`;
  const id = await createGroup(page, name, "EUR");
  const bob = await joinedMember(browser, extraHTTPHeaders, await inviteLink(page), name);
  await page.reload();

  await addExpenseWith(page, {
    description: "Dinner at Luigi's",
    amount: "60.00",
    currency: "EUR",
    date: "2026-12-02",
    payer: alice,
  });
  await addExpenseWith(page, {
    description: "Taxi 100% fare",
    amount: "20.00",
    currency: "EUR",
    date: "2026-12-05",
    payer: bob.email,
    without: [alice],
  });
  await addExpenseWith(page, {
    description: "DINNER in New York",
    amount: "100.00",
    currency: "USD",
    date: "2026-12-10",
    payer: alice,
  });
  await addExpenseWith(page, {
    description: "Museum",
    amount: "30.00",
    currency: "EUR",
    date: "2026-12-15",
    payer: alice,
    without: [bob.email],
  });

  await page.getByRole("link", { name: "Search expenses" }).click();
  await expect(page.getByRole("heading", { level: 1, name: "Search expenses" })).toBeVisible();
  await expect(page.getByText("4 expenses.")).toBeVisible();

  // Text, case-insensitive, by keyboard: type and press Enter.
  const text = page.getByLabel("Description contains");
  await text.focus();
  await expect(text).toBeFocused();
  await page.keyboard.type("dinner");
  await page.keyboard.press("Enter");
  await expect(page).toHaveURL(/[?&]q=dinner(&|$)/);
  await expect(results(page)).toHaveText(["DINNER in New York", "Dinner at Luigi's"]);
  await expect(page.getByText("2 expenses match.")).toBeVisible();

  // Combined with the currency the expense was entered in.
  await page.getByLabel("Currency entered in").selectOption("USD");
  await page.getByRole("button", { name: "Search" }).click();
  await expect(page).toHaveURL(/currency=USD/);
  await expect(results(page)).toHaveText(["DINNER in New York"]);

  // A reload shows the same result and the same filters.
  await page.reload();
  await expect(results(page)).toHaveText(["DINNER in New York"]);
  await expect(page.getByLabel("Description contains")).toHaveValue("dinner");
  await expect(page.getByLabel("Currency entered in")).toHaveValue("USD");

  // Participant and an inclusive date range, then the payer on top.
  await page.getByRole("link", { name: "Clear filters" }).click();
  await expect(page).toHaveURL(`/groups/${id}/expenses`);
  await expect(page.getByText("4 expenses.")).toBeVisible();
  // The fields are empty again.
  await expect(page.getByLabel("Description contains")).toHaveValue("");
  await expect(page.getByLabel("Currency entered in")).toHaveValue("");
  await page.getByLabel("Shared by").selectOption({ label: bob.email });
  await page.getByLabel("Date from").fill("2026-12-05");
  await page.getByLabel("Date to").fill("2026-12-15");
  await page.getByRole("button", { name: "Search" }).click();
  await expect(results(page)).toHaveText(["DINNER in New York", "Taxi 100% fare"]);
  await page.getByLabel("Paid by").selectOption({ label: alice });
  await page.getByRole("button", { name: "Search" }).click();
  await expect(results(page)).toHaveText(["DINNER in New York"]);

  // A shared link opens the same result for another member.
  await bob.page.goto(page.url());
  await expect(results(bob.page)).toHaveText(["DINNER in New York"]);
  await expect(bob.page.getByLabel("Paid by").locator("option:checked")).toHaveText(alice);
  await expect(bob.page.getByLabel("Date from")).toHaveValue("2026-12-05");

  // `%` matches itself, not any text.
  await page.goto(`/groups/${id}/expenses?q=${encodeURIComponent("100%")}`);
  await expect(results(page)).toHaveText(["Taxi 100% fare"]);
  await page.goto(`/groups/${id}/expenses?q=${encodeURIComponent("%")}`);
  await expect(results(page)).toHaveText(["Taxi 100% fare"]);

  // No match.
  await page.goto(`/groups/${id}/expenses?q=nothing-like-this`);
  await expect(page.getByText("No expenses match these filters.")).toBeVisible();
  await expect(results(page)).toHaveCount(0);
  await bob.context.close();
});

test("ignores invalid filters and says why", async ({ page }) => {
  const email = uniqueEmail();
  await signIn(page, email);
  const id = await createGroup(page, `Invalid ${randomUUID().slice(0, 8)}`, "EUR");
  await addExpenseWith(page, {
    description: "Lunch",
    amount: "12.00",
    currency: "EUR",
    date: "2026-12-03",
    payer: email,
  });

  const query = new URLSearchParams({
    q: "lunch",
    payer: "not-a-user",
    participant: randomUUID(),
    from: "2026-02-30",
    currency: "XYZ",
  });
  const response = await page.goto(`/groups/${id}/expenses?${query}`);
  expect(response?.status()).toBe(200);
  // The valid text filter still applies; the others are ignored.
  await expect(results(page)).toHaveText(["Lunch"]);
  await expect(page.getByLabel("Paid by")).toHaveAttribute("aria-invalid", "true");
  await expect(page.getByLabel("Paid by")).toHaveValue("");
  await expect(page.getByLabel("Shared by")).toHaveAccessibleDescription(
    "That person is not in this group, so this filter was ignored.",
  );
  await expect(page.getByLabel("Date from")).toHaveAccessibleDescription(
    "That is not a valid date, so it was ignored.",
  );
  await expect(page.getByLabel("Currency entered in")).toHaveAccessibleDescription(
    "That is not a currency code, so this filter was ignored.",
  );

  // An end before the start: both dates are ignored.
  await page.goto(`/groups/${id}/expenses?from=2026-12-10&to=2026-12-01`);
  await expect(results(page)).toHaveText(["Lunch"]);
  await expect(page.getByLabel("Date to")).toHaveAccessibleDescription(
    "The end date is before the start date, so both dates were ignored.",
  );
});

test("pages through a long filtered list, showing every match exactly once", async ({ page }) => {
  await signIn(page, uniqueEmail());
  const id = await createGroup(page, `Long ${randomUUID().slice(0, 8)}`, "EUR");
  await insertExpenses(id, "Coffee", 110);
  await insertExpenses(id, "Tea", 30);

  // The group page: the latest 20, the real total and a link to the rest.
  await page.reload();
  const latest = page.getByRole("region", { name: "Expenses" });
  await expect(latest.getByRole("listitem")).toHaveCount(20);
  await expect(page.getByText("140 expenses", { exact: true })).toBeVisible();
  await latest.getByRole("link", { name: "Show all 140 expenses" }).click();
  await expect(page.getByText("140 expenses.", { exact: true })).toBeVisible();
  await expect(results(page)).toHaveCount(50);

  await page.getByLabel("Description contains").fill("coffee");
  await page.getByRole("button", { name: "Search" }).click();
  await expect(page).toHaveURL(/[?&]q=coffee(&|$)/);
  const pages = page.getByRole("navigation", { name: "Expense pages" });
  const older = pages.getByRole("link", { name: "Older" });
  const newest = pages.getByRole("link", { name: "Newest" });
  const seen: string[] = [];
  for (const size of [50, 50, 10]) {
    await expect(newest).toHaveCount(seen.length === 0 ? 0 : 1);
    if (seen.length > 0) await expect(results(page).first()).not.toHaveText(seen.at(-50)!);
    await expect(results(page)).toHaveCount(size);
    await expect(page.getByText("110 expenses match.")).toBeVisible();
    seen.push(...(await results(page).allTextContents()));
    if (size === 50) await older.click();
  }
  await expect(older).toHaveCount(0);
  const all = Array.from({ length: 110 }, (_, n) => `Coffee ${n + 1}`);
  expect([...seen].sort()).toEqual(all.sort());

  // Submitting the filters again starts at the newest page; so does "Newest", with the filter on.
  const lastPage = page.url();
  await page.getByRole("button", { name: "Search" }).click();
  await expect(results(page).first()).toHaveText(seen[0]!);
  expect(new URL(page.url()).searchParams.has("before")).toBe(false);
  await page.goto(lastPage);
  await newest.click();
  await expect(page).toHaveURL(`/groups/${id}/expenses?q=coffee`);
  await expect(results(page).first()).toHaveText(seen[0]!);

  // A malformed cursor shows the newest page.
  await page.goto(`/groups/${id}/expenses?q=coffee&before=2026-12-05_1_nope`);
  await expect(results(page).first()).toHaveText(seen[0]!);
  await expect(newest).toHaveCount(0);
});

test("edit and delete links name the expense's date and amount", async ({ page, baseURL }) => {
  await signIn(page, uniqueEmail());
  const id = await createGroup(page, `Names ${randomUUID().slice(0, 8)}`, "EUR");
  await insertExpenses(id, "Coffee", 1);
  await page.goto(`/groups/${id}/expenses`);
  const link = (name: string) => page.getByRole("link", { name, exact: true });
  await expect(link("Edit Coffee 1, Dec 1, 2026, €10.01")).toHaveText("Edit");
  await expect(link("Delete Coffee 1, Dec 1, 2026, €10.01")).toHaveText("Delete");

  await page.context().addCookies([{ name: "NEXT_LOCALE", value: "de", url: baseURL! }]);
  await page.reload();
  await expect(link("Coffee 1 bearbeiten, 01.12.2026, 10,01 €")).toHaveText("Bearbeiten");
  await expect(link("Coffee 1 löschen, 01.12.2026, 10,01 €")).toHaveText("Löschen");
});

test("non-members get 404 and signed-out visitors are sent to sign in", async ({
  page,
  browser,
  extraHTTPHeaders,
}) => {
  const email = uniqueEmail();
  await signIn(page, email);
  const id = await createGroup(page, `Private ${randomUUID().slice(0, 8)}`, "EUR");
  await addExpenseWith(page, {
    description: "Secret dinner",
    amount: "10.00",
    currency: "EUR",
    date: "2026-12-03",
    payer: email,
  });
  const path = `/groups/${id}/expenses?q=secret`;

  const outsiderContext = await browser.newContext({ extraHTTPHeaders });
  const outsider = await outsiderContext.newPage();
  await signIn(outsider, uniqueEmail());
  const asOutsider = await outsider.goto(path);
  expect(asOutsider?.status()).toBe(404);
  await expect(outsider.getByText("Secret dinner")).toHaveCount(0);
  expect((await outsider.goto(`/groups/${randomUUID()}/expenses`))?.status()).toBe(404);
  expect((await outsider.goto("/groups/not-a-group/expenses"))?.status()).toBe(404);
  await outsiderContext.close();

  const signedOutContext = await browser.newContext({ extraHTTPHeaders });
  const signedOut = await signedOutContext.newPage();
  await signedOut.goto(path);
  await expect(signedOut).toHaveURL(/\/sign-in\?next=/);
  await expect(signedOut.getByText("Secret dinner")).toHaveCount(0);
  await signedOutContext.close();

  // The member sees it, so the requests above did reach the page.
  await page.goto(path);
  await expect(results(page)).toHaveText(["Secret dinner"]);
});
