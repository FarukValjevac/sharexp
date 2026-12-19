import { randomUUID } from "node:crypto";
import type { Page } from "@playwright/test";
import { expect, signIn, test, uniqueEmail } from "./auth";
import {
  addExpense,
  addPayment,
  createGroup,
  inviteLink,
  joinedMember,
  removeMember,
} from "./groups";

const settleRegion = (page: Page) => page.getByRole("region", { name: "Settle up" });
const suggestionItems = (page: Page) => settleRegion(page).getByRole("listitem");
const paymentItems = (page: Page) =>
  page.getByRole("region", { name: "Payments" }).getByRole("listitem");
const activityItems = (page: Page) =>
  page.getByRole("region", { name: "Activity" }).getByRole("listitem");
const markAsPaid = (page: Page, transfer: string) =>
  page.getByRole("link", { name: `Mark as paid: ${transfer}` });
const staleNotice = (page: Page) =>
  page.getByRole("alert").filter({ hasText: "That suggestion has changed" });

/** Today as the group page shows a payment date (the e2e server runs on this machine). */
function todayShown(): string {
  const now = new Date();
  const utcMidnight = new Date(Date.UTC(now.getFullYear(), now.getMonth(), now.getDate()));
  return new Intl.DateTimeFormat("en", { dateStyle: "medium", timeZone: "UTC" }).format(
    utcMidnight,
  );
}

/** The fields of the form on `page` that has the button `button`, as a hand-made request sends them. */
async function formFields(page: Page, button: string): Promise<Record<string, string>> {
  return page
    .locator("form")
    .filter({ has: page.getByRole("button", { name: button }) })
    .evaluate((form) =>
      Object.fromEntries(
        [...new FormData(form as HTMLFormElement)].map(([key, value]) => [key, String(value)]),
      ),
    );
}

/**
 * A EUR group of a freshly signed-in creator on `page` and a joined member, after the creator
 * paid 30.00 split evenly: the member owes the creator 15.00.
 */
async function groupWithDebt(
  page: Page,
  browser: Parameters<typeof joinedMember>[0],
  extraHTTPHeaders: Record<string, string> | undefined,
) {
  const email = uniqueEmail();
  await signIn(page, email);
  const name = `Trip ${randomUUID().slice(0, 8)}`;
  const id = await createGroup(page, name, "EUR");
  const member = await joinedMember(browser, extraHTTPHeaders, await inviteLink(page), name);
  await page.reload();
  await expect(settleRegion(page)).toContainText("Everyone is settled.");
  await addExpense(page, { description: "Hotel", amount: "30.00" });
  return { id, name, email, member };
}

test("a member marks a suggestion as paid by keyboard and can leave afterwards", async ({
  page,
  browser,
  extraHTTPHeaders,
}) => {
  const { id, email, member } = await groupWithDebt(page, browser, extraHTTPHeaders);
  const transfer = `${member.email} pays ${email} €15.00`;
  await expect(suggestionItems(page)).toHaveCount(1);
  await expect(suggestionItems(page).first()).toContainText(transfer);

  // Owing, the member cannot leave yet.
  await member.page.reload();
  await expect(member.page.getByText("You owe €15.00.")).toBeVisible();
  await expect(member.page.getByRole("link", { name: "Leave group" })).toHaveCount(0);

  // Tab from "Record payment" to the suggestion's link, Enter opens the confirm page.
  await member.page.getByRole("link", { name: "Record payment" }).focus();
  await member.page.keyboard.press("Tab");
  await expect(markAsPaid(member.page, transfer)).toBeFocused();
  await member.page.keyboard.press("Enter");
  await expect(member.page).toHaveURL(new RegExp(`/groups/${id}/settle\\?`));
  await expect(member.page.getByRole("heading", { level: 1, name: "Mark as paid?" })).toBeVisible();
  await expect(
    member.page.getByText(`a payment of €15.00 from ${member.email} to ${email}, dated today`),
  ).toBeVisible();

  // Shift+Tab from the back link reaches the button; Enter records the payment.
  await member.page.getByRole("link", { name: "Back to the group" }).focus();
  await member.page.keyboard.press("Shift+Tab");
  const confirm = member.page.getByRole("button", { name: "Mark as paid" });
  await expect(confirm).toBeFocused();
  await member.page.keyboard.press("Enter");
  await expect(member.page).toHaveURL(new RegExp(`/groups/${id}$`));

  // Recorded once, dated today, in the activity; nobody owes anything any more.
  await expect(settleRegion(member.page)).toContainText("Everyone is settled.");
  await expect(suggestionItems(member.page)).toHaveCount(0);
  await expect(paymentItems(member.page)).toHaveCount(1);
  await expect(paymentItems(member.page).first()).toContainText(
    `${member.email} paid ${email} €15.00`,
  );
  await expect(paymentItems(member.page).first()).toContainText(todayShown());
  await expect(activityItems(member.page).first()).toContainText(
    `${member.email} recorded a payment: ${member.email} paid ${email} €15.00`,
  );

  // Settled, the member may leave.
  await member.page.getByRole("link", { name: "Leave group" }).click();
  await member.page.getByRole("button", { name: "Leave group" }).click();
  await expect(member.page).toHaveURL(/\/$/);
  await page.reload();
  await expect(page.getByRole("region", { name: "Members" })).not.toContainText(member.email);
  await member.context.close();
});

test("a suggestion that changed in the meantime records nothing", async ({
  page,
  browser,
  extraHTTPHeaders,
}) => {
  const { id, email, member } = await groupWithDebt(page, browser, extraHTTPHeaders);
  await markAsPaid(page, `${member.email} pays ${email} €15.00`).click();
  await expect(page.getByRole("heading", { level: 1, name: "Mark as paid?" })).toBeVisible();
  const staleUrl = page.url();

  // Meanwhile the member pays 5.00 by hand: the suggestion is now 10.00.
  await member.page.reload();
  await addPayment(member.page, { to: email, amount: "5.00" });

  await page.getByRole("button", { name: "Mark as paid" }).click();
  await expect(page).toHaveURL(new RegExp(`/groups/${id}\\?notice=stale$`));
  await expect(staleNotice(page)).toBeVisible();
  await expect(paymentItems(page)).toHaveCount(1);
  await expect(paymentItems(page).first()).toContainText(`${member.email} paid ${email} €5.00`);
  await expect(suggestionItems(page).first()).toContainText(`${member.email} pays ${email} €10.00`);

  // Opening the old confirm page again goes straight back with the notice.
  await page.goto(staleUrl);
  await expect(page).toHaveURL(new RegExp(`/groups/${id}\\?notice=stale$`));
  await expect(staleNotice(page)).toBeVisible();
  await expect(paymentItems(page)).toHaveCount(1);
  await member.context.close();
});

test("two members confirming the same suggestion at once record it only once", async ({
  page,
  browser,
  extraHTTPHeaders,
}) => {
  const { id, email, member } = await groupWithDebt(page, browser, extraHTTPHeaders);
  const href = await markAsPaid(page, `${member.email} pays ${email} €15.00`).getAttribute("href");
  await page.goto(href!);
  const fields = await formFields(page, "Mark as paid");
  const origin = new URL(page.url()).origin;
  await member.page.goto(href!);
  await expect(member.page.getByRole("button", { name: "Mark as paid" })).toBeVisible();

  // Both confirm forms are sent together, by the creator and by the member.
  const responses = await Promise.all(
    [page, member.page].map((as) =>
      as.request.post(href!, { multipart: fields, headers: { origin }, maxRedirects: 0 }),
    ),
  );
  expect(responses.map((response) => response.status())).toEqual([303, 303]);
  const targets = responses
    .map((response) => new URL(response.headers()["location"] ?? "", origin))
    .map(({ pathname, search }) => `${pathname}${search}`)
    .sort();
  expect(targets).toEqual([`/groups/${id}`, `/groups/${id}?notice=stale`]);

  await page.goto(`/groups/${id}`);
  await expect(paymentItems(page)).toHaveCount(1);
  await expect(paymentItems(page).first()).toContainText(`${member.email} paid ${email} €15.00`);
  await expect(settleRegion(page)).toContainText("Everyone is settled.");
  await member.context.close();
});

test("a transfer too large for one payment is not offered and records nothing", async ({
  page,
  browser,
  extraHTTPHeaders,
}) => {
  const { id, email, member } = await groupWithDebt(page, browser, extraHTTPHeaders);
  for (const description of ["Boat", "Villa", "Jet"]) {
    await addExpense(page, { description, amount: "10000000.00" });
  }
  const transfer = `${member.email} pays ${email} €15,000,015.00`;
  await expect(suggestionItems(page).first()).toContainText(transfer);
  await expect(suggestionItems(page).first()).toContainText("Too large for one payment");
  await expect(markAsPaid(page, transfer)).toHaveCount(0);

  // A hand-made confirm page for it goes back with a notice and records nothing. The payment
  // form's choices carry the user ids.
  await page.goto(`/groups/${id}/payments/new`);
  const from = page.getByLabel("From");
  const userId = async (who: string) =>
    (await from.getByRole("option", { name: who, exact: true }).getAttribute("value"))!;
  const query = new URLSearchParams({
    from: await userId(member.email),
    to: await userId(email),
    amount: "1500001500",
  });
  await page.goto(`/groups/${id}/settle?${query}`);
  await expect(page).toHaveURL(new RegExp(`/groups/${id}\\?notice=too-large$`));
  await expect(
    page.getByRole("alert").filter({ hasText: "too large to record as one payment" }),
  ).toBeVisible();
  await expect(paymentItems(page)).toHaveCount(0);
  await member.context.close();
});

test("a removed member with a balance is offered as former until a payment settles them", async ({
  page,
  browser,
  extraHTTPHeaders,
}) => {
  const { id, email, member } = await groupWithDebt(page, browser, extraHTTPHeaders);
  const former = `${member.email} (former member)`;
  await member.context.close();
  await removeMember(page, member.email);

  // In the suggestions and in both choices of the payment form, marked as former.
  await expect(suggestionItems(page)).toHaveCount(1);
  await expect(suggestionItems(page).first()).toContainText(`${former} pays ${email} €15.00`);
  await page.goto(`/groups/${id}/payments/new`);
  await expect(page.getByLabel("From").getByRole("option", { name: former })).toHaveCount(1);
  await expect(
    page.getByLabel("To", { exact: true }).getByRole("option", { name: former }),
  ).toHaveCount(1);

  // The creator records the former member's payment by hand, by keyboard from the receiver on:
  // Tab to the amount, type it, Enter submits.
  await page.getByLabel("From").selectOption({ label: former });
  await page.getByLabel("To", { exact: true }).selectOption({ label: email });
  await page.getByLabel("To", { exact: true }).focus();
  await page.keyboard.press("Tab");
  await expect(page.getByLabel("Amount (EUR)")).toBeFocused();
  await page.keyboard.type("15.00");
  await page.keyboard.press("Enter");
  await expect(page).toHaveURL(new RegExp(`/groups/${id}$`));
  await expect(paymentItems(page).first()).toContainText(`${member.email} paid ${email} €15.00`);
  await expect(settleRegion(page)).toContainText("Everyone is settled.");
  await expect(settleRegion(page)).not.toContainText(member.email);
  await expect(page.getByRole("region", { name: "Balances" })).not.toContainText(member.email);

  // Settled, they are no longer offered in the payment form.
  await page.goto(`/groups/${id}/payments/new`);
  await expect(page.getByLabel("From").getByRole("option")).toHaveCount(1);
  await expect(page.getByLabel("From").getByRole("option", { name: member.email })).toHaveCount(0);
  await expect(
    page.getByLabel("To", { exact: true }).getByRole("option", { name: member.email }),
  ).toHaveCount(0);
});

test("a non-member gets 404 on the confirm page and cannot mark a transfer as paid", async ({
  page,
  browser,
  extraHTTPHeaders,
}) => {
  const { id, name, email, member } = await groupWithDebt(page, browser, extraHTTPHeaders);
  const href = await markAsPaid(page, `${member.email} pays ${email} €15.00`).getAttribute("href");
  expect(href).toMatch(new RegExp(`^/groups/${id}/settle\\?`));

  const outsiderContext = await browser.newContext({ extraHTTPHeaders });
  const outsider = await outsiderContext.newPage();
  await signIn(outsider, uniqueEmail());
  const response = await outsider.goto(href!);
  expect(response?.status()).toBe(404);
  await expect(outsider.getByRole("heading", { level: 1, name: "Page not found" })).toBeVisible();
  await expect(outsider.getByText(name)).toHaveCount(0);

  // A hand-made request with the creator's confirm form: 404 for the outsider, nothing recorded.
  await page.goto(href!);
  const fields = await formFields(page, "Mark as paid");
  const origin = new URL(page.url()).origin;
  const post = (as: Page) =>
    as.request.post(href!, { multipart: fields, headers: { origin }, maxRedirects: 0 });
  expect((await post(outsider)).status()).toBe(404);
  await page.goto(`/groups/${id}`);
  await expect(paymentItems(page)).toHaveCount(0);
  await expect(suggestionItems(page)).toHaveCount(1);

  // The same request from the creator is recorded, so the one above did reach the action.
  expect((await post(page)).status()).toBe(303);
  await page.reload();
  await expect(paymentItems(page)).toHaveCount(1);
  await expect(settleRegion(page)).toContainText("Everyone is settled.");
  await member.context.close();
  await outsiderContext.close();
});
