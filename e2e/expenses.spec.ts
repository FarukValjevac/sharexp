import { randomUUID } from "node:crypto";
import type { Page } from "@playwright/test";
import { expect, signIn, test, uniqueEmail } from "./auth";
import { addExpense, createGroup, inviteLink, joinedMember, removeMember } from "./groups";

const expenseItems = (page: Page) =>
  page.getByRole("region", { name: "Expenses" }).getByRole("listitem");
const activityItems = (page: Page) =>
  page.getByRole("region", { name: "Activity" }).getByRole("listitem");

/** The id of the listed expense `description`, read from its edit link. */
async function expenseIdOf(page: Page, description: string): Promise<string> {
  const href = await page.getByRole("link", { name: `Edit ${description}` }).getAttribute("href");
  const id = href?.split("/").at(-2);
  expect(id).toMatch(/^[0-9a-f-]{36}$/);
  return id!;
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

/** A group created by a freshly signed-in user on `page`. */
async function newGroup(page: Page) {
  const email = uniqueEmail();
  await signIn(page, email);
  const name = `Flat ${randomUUID().slice(0, 8)}`;
  const id = await createGroup(page, name);
  return { id, name, email };
}

test("a member adds an expense by keyboard and sees it in the list", async ({ page }) => {
  const { id, email } = await newGroup(page);
  await expect(page.getByText("No expenses yet.")).toBeVisible();

  const add = page.getByRole("link", { name: "Add expense" });
  await add.focus();
  await page.keyboard.press("Enter");
  await expect(page.getByRole("heading", { level: 1, name: "Add expense" })).toBeVisible();
  await expect(page).toHaveURL(`/groups/${id}/expenses/new`);

  // Defaults: today, paid by me, split evenly among everyone.
  const today = await page.getByLabel("Date").inputValue();
  expect(today).toMatch(/^\d{4}-\d{2}-\d{2}$/);
  await expect(page.getByLabel("Paid by")).toHaveValue(/^[0-9a-f-]{36}$/);
  await expect(page.getByLabel("Paid by").locator("option:checked")).toHaveText(email);
  await expect(page.getByRole("radio", { name: "Evenly" })).toBeChecked();
  await expect(page.getByRole("checkbox", { name: email })).toBeChecked();

  const description = page.getByLabel("Description");
  await description.focus();
  await page.keyboard.type("Groceries");
  await page.keyboard.press("Tab");
  await expect(page.getByLabel("Amount (EUR)", { exact: true })).toBeFocused();
  await page.keyboard.type("30,5");
  await page.keyboard.press("Enter");

  await expect(page).toHaveURL(`/groups/${id}`);
  await expect(expenseItems(page)).toHaveCount(1);
  const item = expenseItems(page).first();
  await expect(item).toContainText("Groceries");
  await expect(item).toContainText("€30.50");
  await expect(item).toContainText(`Paid by ${email}`);
  const [year, month, day] = today.split("-").map(Number);
  const shown = new Intl.DateTimeFormat("en", { dateStyle: "medium", timeZone: "UTC" }).format(
    new Date(Date.UTC(year!, month! - 1, day!)),
  );
  await expect(item).toContainText(shown);

  // Newest first.
  await addExpense(page, { description: "Cinema", amount: "12" });
  await expect(expenseItems(page)).toHaveCount(2);
  await expect(expenseItems(page).first()).toContainText("Cinema");
  await expect(expenseItems(page).first()).toContainText("€12.00");
});

test("errors show next to the field and the form keeps what was entered", async ({ page }) => {
  const { id, email } = await newGroup(page);
  await page.goto(`/groups/${id}/expenses/new`);

  // An empty description and too many decimals.
  await page.getByLabel("Amount (EUR)", { exact: true }).fill("10.555");
  await page.getByRole("button", { name: "Add expense" }).click();
  await expect(page.getByLabel("Description")).toHaveAccessibleDescription("Enter a description.");
  await expect(page.getByLabel("Amount (EUR)", { exact: true })).toHaveAccessibleDescription(
    "Use at most 2 decimals.",
  );
  await expect(page.getByRole("alert").filter({ hasText: "Enter a description." })).toBeVisible();
  await expect(page.getByLabel("Amount (EUR)", { exact: true })).toHaveValue("10.555");

  // Exact amounts that do not add up: the difference is shown next to the participants.
  await page.getByLabel("Description").fill("Train");
  await page.getByLabel("Amount (EUR)", { exact: true }).fill("30");
  await page.getByRole("radio", { name: "By exact amounts" }).check();
  const part = page.getByLabel(`Amount (EUR) for ${email}`);
  await expect(part).toBeVisible();
  await expect(page.getByLabel(`Shares for ${email}`)).toBeHidden();
  await part.fill("10");
  await page.getByRole("button", { name: "Add expense" }).click();

  const message = "The amounts add up to €20.00 less than the total.";
  await expect(page.getByRole("alert").filter({ hasText: message })).toBeVisible();
  await expect(page.getByRole("group", { name: "Shared by" })).toHaveAccessibleDescription(
    new RegExp(message.replace(/[.$]/g, "\\$&")),
  );
  await expect(page.getByLabel("Description")).toHaveValue("Train");
  await expect(page.getByRole("radio", { name: "By exact amounts" })).toBeChecked();
  await expect(part).toHaveValue("10");

  // Fixing it saves the expense.
  await part.fill("30");
  await page.getByRole("button", { name: "Add expense" }).click();
  await expect(page).toHaveURL(`/groups/${id}`);
  await expect(expenseItems(page).first()).toContainText("Train");
  await expect(expenseItems(page).first()).toContainText("€30.00");
});

test("a non-member gets 404 on the new expense page and from the add action", async ({
  page,
  browser,
  extraHTTPHeaders,
}) => {
  const { id, name } = await newGroup(page);
  const outsiderContext = await browser.newContext({ extraHTTPHeaders });
  const outsider = await outsiderContext.newPage();
  await signIn(outsider, uniqueEmail());

  const response = await outsider.goto(`/groups/${id}/expenses/new`);
  expect(response?.status()).toBe(404);
  await expect(outsider.getByRole("heading", { level: 1, name: "Page not found" })).toBeVisible();
  await expect(outsider.getByText(name)).toHaveCount(0);

  // A hand-made add request: the fields of the member's filled-in form, posted by the outsider.
  const path = `/groups/${id}/expenses/new`;
  await page.goto(path);
  await page.getByLabel("Description").fill("Hand-made");
  await page.getByLabel("Amount (EUR)", { exact: true }).fill("5");
  const fields = await formFields(page, "Add expense");
  const origin = new URL(page.url()).origin;
  const post = (as: Page) =>
    as.request.post(path, { multipart: fields, headers: { origin }, maxRedirects: 0 });

  expect((await post(outsider)).status()).toBe(404);
  await page.goto(`/groups/${id}`);
  await expect(expenseItems(page)).toHaveCount(0);

  // The same request from the member adds it, so the request above did reach the action.
  expect((await post(page)).status()).toBe(303);
  await page.reload();
  await expect(expenseItems(page)).toHaveCount(1);
  await expect(expenseItems(page).first()).toContainText("Hand-made");
  await outsiderContext.close();
});

test("a member edits and deletes an expense and the activity shows each change", async ({
  page,
}) => {
  const { id, email } = await newGroup(page);
  // A new group's activity holds only the creator joining.
  await expect(activityItems(page)).toHaveCount(1);
  await expect(activityItems(page).first()).toContainText(`${email} joined the group`);
  await addExpense(page, { description: "Groceries", amount: "30" });
  await expect(activityItems(page)).toHaveCount(2);
  await expect(activityItems(page).first()).toContainText(`${email} added Groceries (€30.00)`);
  const time = activityItems(page).first().locator("time");
  const dateTime = await time.getAttribute("datetime");
  expect(dateTime).toMatch(/^\d{4}-/);
  // The time names its zone (the app server runs on this machine, so in this zone).
  const shownAt = new Intl.DateTimeFormat("en", {
    year: "numeric",
    month: "short",
    day: "numeric",
    hour: "numeric",
    minute: "2-digit",
    timeZoneName: "short",
  }).formatToParts(new Date(dateTime!));
  await expect(time).toHaveText(shownAt.map((part) => part.value).join(""));
  expect(shownAt.some((part) => part.type === "timeZoneName")).toBe(true);

  // Edit by keyboard: the form shows the stored values.
  const edit = page.getByRole("link", { name: "Edit Groceries" });
  await edit.focus();
  await page.keyboard.press("Enter");
  await expect(page.getByRole("heading", { level: 1, name: "Edit Groceries" })).toBeVisible();
  await expect(page.getByLabel("Description")).toHaveValue("Groceries");
  await expect(page.getByLabel("Amount (EUR)", { exact: true })).toHaveValue("30.00");
  await expect(page.getByRole("radio", { name: "Evenly" })).toBeChecked();
  await expect(page.getByRole("checkbox", { name: email })).toBeChecked();

  await page.getByLabel("Description").fill("Weekly groceries");
  await page.getByLabel("Amount (EUR)", { exact: true }).fill("45,2");
  await page.getByRole("radio", { name: "By percentage" }).check();
  await page.getByLabel(`Percent for ${email}`).fill("100");
  await page.getByRole("button", { name: "Save changes" }).focus();
  await page.keyboard.press("Enter");

  await expect(page).toHaveURL(`/groups/${id}`);
  await expect(expenseItems(page)).toHaveCount(1);
  await expect(expenseItems(page).first()).toContainText("Weekly groceries");
  await expect(expenseItems(page).first()).toContainText("€45.20");
  await expect(activityItems(page)).toHaveCount(3);
  await expect(activityItems(page).first()).toContainText(
    `${email} edited Weekly groceries (€45.20)`,
  );

  // The stored split shows again on the next edit.
  await page.getByRole("link", { name: "Edit Weekly groceries" }).click();
  await expect(page.getByRole("radio", { name: "By percentage" })).toBeChecked();
  await expect(page.getByLabel(`Percent for ${email}`)).toHaveValue("100.00");
  await page.getByRole("link", { name: "Cancel" }).click();

  // Delete: a confirm page first; "Back to the group" keeps the expense.
  await page.getByRole("link", { name: "Delete Weekly groceries" }).click();
  await expect(
    page.getByRole("heading", { level: 1, name: "Delete Weekly groceries?" }),
  ).toBeVisible();
  await page.getByRole("link", { name: "Back to the group" }).click();
  await expect(expenseItems(page)).toHaveCount(1);

  await page.getByRole("link", { name: "Delete Weekly groceries" }).click();
  await page.getByRole("button", { name: "Delete expense" }).click();
  await expect(page).toHaveURL(`/groups/${id}`);
  await expect(page.getByText("No expenses yet.")).toBeVisible();
  await expect(activityItems(page)).toHaveCount(4);
  await expect(activityItems(page).first()).toContainText(
    `${email} deleted Weekly groceries (€45.20)`,
  );
  await expect(activityItems(page).nth(2)).toContainText(`${email} added Groceries (€30.00)`);
  await expect(activityItems(page).nth(3)).toContainText(`${email} joined the group`);
});

test("people on an expense who left the group stay on it when it is edited; no one else may be added", async ({
  page,
  browser,
  extraHTTPHeaders,
}) => {
  const { id, name } = await newGroup(page);
  const link = await inviteLink(page);
  const b = await joinedMember(browser, extraHTTPHeaders, link, name);
  await page.reload();
  // Split evenly between the creator and B.
  await addExpense(page, { description: "Dinner", amount: "40" });
  const expenseId = await expenseIdOf(page, "Dinner");
  const editPath = `/groups/${id}/expenses/${expenseId}/edit`;

  // C joins after the expense, so C was never on it.
  const c = await joinedMember(browser, extraHTTPHeaders, link, name);
  await page.goto(editPath);
  const userIdOf = (email: string) =>
    page.getByLabel("Paid by").locator("option", { hasText: email }).getAttribute("value");
  const bId = await userIdOf(b.email);
  const cId = await userIdOf(c.email);
  expect(bId).toMatch(/^[0-9a-f-]{36}$/);
  expect(cId).toMatch(/^[0-9a-f-]{36}$/);

  await page.goto(`/groups/${id}`);
  await removeMember(page, b.email);
  await removeMember(page, c.email);

  // B is still offered and checked; C is not offered.
  await page.goto(editPath);
  await expect(page.getByRole("checkbox", { name: b.email })).toBeChecked();
  await expect(page.getByRole("checkbox", { name: c.email })).toHaveCount(0);
  await expect(page.getByLabel("Paid by").locator("option", { hasText: c.email })).toHaveCount(0);

  // Saving with B as payer and participant works.
  await page.getByLabel("Description").fill("Dinner out");
  await page.getByLabel("Paid by").selectOption(bId!);
  await page.getByRole("button", { name: "Save changes" }).click();
  await expect(page).toHaveURL(`/groups/${id}`);
  await expect(expenseItems(page).first()).toContainText("Dinner out");
  await expect(expenseItems(page).first()).toContainText(`Paid by ${b.email}`);
  await expect(expenseItems(page).first()).toContainText("€40.00");

  // Hand-made edit requests: C, who left and was never on the expense, is refused as payer and
  // as participant; the same request with B is saved.
  await page.goto(editPath);
  const form = page
    .locator("form")
    .filter({ has: page.getByRole("button", { name: "Save changes" }) });
  const entries = await form.evaluate((element) =>
    [...new FormData(element as HTMLFormElement)].map(([key, value]) => [key, String(value)]),
  );
  const origin = new URL(page.url()).origin;
  const post = (change: (fields: FormData) => void) => {
    const fields = new FormData();
    for (const [key, value] of entries) fields.append(key!, value!);
    change(fields);
    return page.request.post(editPath, { multipart: fields, headers: { origin }, maxRedirects: 0 });
  };

  const asPayer = (payer: string, description: string) => (fields: FormData) => {
    fields.set("paidBy", payer);
    fields.set("description", description);
  };
  const withParticipant = (person: string, description: string) => (fields: FormData) => {
    fields.append("participants", person);
    fields.set("description", description);
  };
  // The form comes back with an error (200) instead of the redirect after saving (303).
  expect((await post(asPayer(cId!, "Dinner for C"))).status()).toBe(200);
  expect((await post(withParticipant(cId!, "Dinner with C"))).status()).toBe(200);
  await page.goto(`/groups/${id}`);
  await expect(expenseItems(page)).toHaveCount(1);
  await expect(expenseItems(page).first()).toContainText("Dinner out");

  expect((await post(asPayer(bId!, "Dinner again"))).status()).toBe(303);
  await page.reload();
  await expect(expenseItems(page).first()).toContainText("Dinner again");
  await expect(expenseItems(page).first()).toContainText(`Paid by ${b.email}`);
  await b.context.close();
  await c.context.close();
});

test("non-members and other groups get 404 on the edit and delete pages and actions", async ({
  page,
  browser,
  extraHTTPHeaders,
}) => {
  const { id, name } = await newGroup(page);
  await addExpense(page, { description: "Taxi", amount: "20" });
  const expenseId = await expenseIdOf(page, "Taxi");
  const editPath = `/groups/${id}/expenses/${expenseId}/edit`;
  const deletePath = `/groups/${id}/expenses/${expenseId}/delete`;

  const outsiderContext = await browser.newContext({ extraHTTPHeaders });
  const outsider = await outsiderContext.newPage();
  await signIn(outsider, uniqueEmail());
  for (const path of [editPath, deletePath]) {
    expect((await outsider.goto(path))?.status()).toBe(404);
    await expect(outsider.getByRole("heading", { level: 1, name: "Page not found" })).toBeVisible();
    await expect(outsider.getByText(name)).toHaveCount(0);
    await expect(outsider.getByText("Taxi")).toHaveCount(0);
  }

  // The member's own second group: the expense id of the first one is not found there, nor is a
  // malformed id.
  const otherId = await createGroup(page, `Other ${randomUUID().slice(0, 8)}`);
  for (const path of [
    `/groups/${otherId}/expenses/${expenseId}/edit`,
    `/groups/${otherId}/expenses/${expenseId}/delete`,
    `/groups/${id}/expenses/not-an-id/edit`,
  ]) {
    expect((await page.goto(path))?.status()).toBe(404);
  }

  const origin = new URL(page.url()).origin;
  const post = (as: Page, path: string, fields: Record<string, string>) =>
    as.request.post(path, { multipart: fields, headers: { origin }, maxRedirects: 0 });

  // Hand-made edit request: refused for the outsider and with another group's id, then accepted.
  await page.goto(editPath);
  await page.getByLabel("Description").fill("Taxi home");
  const editFields = await formFields(page, "Save changes");
  expect((await post(outsider, editPath, editFields)).status()).toBe(404);
  expect((await post(page, editPath, { ...editFields, groupId: otherId })).status()).toBe(404);
  await page.goto(`/groups/${id}`);
  await expect(expenseItems(page).first()).toContainText("Taxi");
  await expect(expenseItems(page).first()).not.toContainText("Taxi home");
  expect((await post(page, editPath, editFields)).status()).toBe(303);
  await page.reload();
  await expect(expenseItems(page).first()).toContainText("Taxi home");

  // Hand-made delete request, the same way.
  await page.goto(deletePath);
  const deleteFields = await formFields(page, "Delete expense");
  expect((await post(outsider, deletePath, deleteFields)).status()).toBe(404);
  expect((await post(page, deletePath, { ...deleteFields, groupId: otherId })).status()).toBe(404);
  await page.goto(`/groups/${id}`);
  await expect(expenseItems(page)).toHaveCount(1);
  expect((await post(page, deletePath, deleteFields)).status()).toBe(303);
  await page.reload();
  await expect(expenseItems(page)).toHaveCount(0);
  await outsiderContext.close();
});
