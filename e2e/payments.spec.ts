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

const paymentItems = (page: Page) =>
  page.getByRole("region", { name: "Payments" }).getByRole("listitem");
const activityItems = (page: Page) =>
  page.getByRole("region", { name: "Activity" }).getByRole("listitem");
const balanceOf = (page: Page, email: string) =>
  page.getByRole("region", { name: "Balances" }).getByRole("listitem").filter({ hasText: email });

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

/** A EUR group created by a freshly signed-in user on `page`. */
async function newGroup(page: Page) {
  const email = uniqueEmail();
  await signIn(page, email);
  const name = `Flat ${randomUUID().slice(0, 8)}`;
  const id = await createGroup(page, name, "EUR");
  return { id, name, email, link: await inviteLink(page) };
}

test("a member records a payment; it is listed, in the activity, and changes balances", async ({
  page,
  browser,
  extraHTTPHeaders,
}) => {
  const { id, name, email, link } = await newGroup(page);
  const member = await joinedMember(browser, extraHTTPHeaders, link, name);
  await page.reload();
  await expect(page.getByText("No payments yet.")).toBeVisible();

  // 30.00 paid by the creator, split evenly: the member owes 15.00.
  await addExpense(page, { description: "Dinner", amount: "30.00" });
  await expect(balanceOf(page, member.email)).toContainText("owes €15.00");

  // Sender and receiver must differ; the error is announced next to the field.
  await member.page.goto(`/groups/${id}/payments/new`);
  await member.page.getByLabel("To", { exact: true }).selectOption({ label: member.email });
  await member.page.getByLabel("Amount (EUR)").fill("15");
  await member.page.getByRole("button", { name: "Record payment" }).click();
  await expect(
    member.page.getByRole("alert").filter({ hasText: "other than the sender" }),
  ).toBeVisible();
  await expect(member.page.getByLabel("To", { exact: true })).toHaveAttribute(
    "aria-invalid",
    "true",
  );

  // The member pays back what they owe.
  await member.page.goto(`/groups/${id}`);
  await addPayment(member.page, { to: email, amount: "15.00" });
  await expect(paymentItems(member.page)).toHaveCount(1);
  await expect(paymentItems(member.page).first()).toContainText(
    `${member.email} paid ${email} €15.00`,
  );
  await expect(activityItems(member.page).first()).toContainText(
    `${member.email} recorded a payment: ${member.email} paid ${email} €15.00`,
  );
  await expect(activityItems(member.page).nth(1)).toContainText(`${email} added Dinner`);

  // Both balances are back at zero, seen by the creator too.
  await page.reload();
  await expect(balanceOf(page, member.email)).toContainText("settled");
  await expect(balanceOf(page, email)).toContainText("settled");

  // Paying more than owed reverses the balance.
  await addPayment(page, { to: member.email, amount: "4.50" });
  await expect(balanceOf(page, email)).toContainText("is owed €4.50");
  await expect(balanceOf(page, member.email)).toContainText("owes €4.50");
  await expect(paymentItems(page)).toHaveCount(2);
  await member.context.close();
});

test("outsiders cannot record payments or be named as a party", async ({
  page,
  browser,
  extraHTTPHeaders,
}) => {
  const { id, name, email, link } = await newGroup(page);
  const member = await joinedMember(browser, extraHTTPHeaders, link, name);

  // The outsider shares another group with the creator, so the creator can learn their user id.
  const otherName = `Club ${randomUUID().slice(0, 8)}`;
  await createGroup(page, otherName, "EUR");
  const outsider = await joinedMember(browser, extraHTTPHeaders, await inviteLink(page), otherName);
  await page.reload();
  const removeHref = await page
    .getByRole("link", { name: `Remove ${outsider.email}` })
    .getAttribute("href");
  const outsiderId = removeHref?.split("/").at(-2);
  expect(outsiderId).toMatch(/^[0-9a-f-]{36}$/);

  // 404 on the page, without the group's name.
  const path = `/groups/${id}/payments/new`;
  const response = await outsider.page.goto(path);
  expect(response?.status()).toBe(404);
  await expect(
    outsider.page.getByRole("heading", { level: 1, name: "Page not found" }),
  ).toBeVisible();
  await expect(outsider.page.getByText(name)).toHaveCount(0);

  // A hand-made request: the creator's filled-in form (creator pays the member 5.00).
  await page.goto(path);
  await page.getByLabel("To", { exact: true }).selectOption({ label: member.email });
  await page.getByLabel("Amount (EUR)").fill("5");
  const fields = await formFields(page, "Record payment");
  const origin = new URL(page.url()).origin;
  const post = (as: Page, change: Record<string, string> = {}) =>
    as.request.post(path, {
      multipart: { ...fields, ...change },
      headers: { origin },
      maxRedirects: 0,
    });

  // Posted by the outsider: 404. Naming the outsider as receiver or sender: refused.
  expect((await post(outsider.page)).status()).toBe(404);
  expect((await post(page, { to: outsiderId! })).status()).not.toBe(303);
  expect((await post(page, { from: outsiderId!, to: email })).status()).not.toBe(303);
  await page.goto(`/groups/${id}`);
  await expect(paymentItems(page)).toHaveCount(0);
  await expect(balanceOf(page, email)).toContainText("settled");
  await expect(page.getByText(outsider.email)).toHaveCount(0);

  // The same request as sent: recorded, so the requests above did reach the action.
  expect((await post(page)).status()).toBe(303);
  await page.reload();
  await expect(paymentItems(page)).toHaveCount(1);
  await expect(paymentItems(page).first()).toContainText(`${email} paid ${member.email} €5.00`);
  await member.context.close();
  await outsider.context.close();
});

/** The id of the payment listed on the group page that is open whose line contains `text`. */
async function paymentIdOf(page: Page, text: string): Promise<string> {
  const href = await paymentItems(page)
    .filter({ hasText: text })
    .getByRole("link", { name: /^Edit payment/ })
    .getAttribute("href");
  const paymentId = href?.split("/").at(-2);
  expect(paymentId).toMatch(/^[0-9a-f-]{36}$/);
  return paymentId!;
}

test("a member edits and deletes a payment by keyboard; balances follow and the activity shows each change", async ({
  page,
  browser,
  extraHTTPHeaders,
}) => {
  const { id, name, email, link } = await newGroup(page);
  const member = await joinedMember(browser, extraHTTPHeaders, link, name);
  await page.reload();
  await addExpense(page, { description: "Dinner", amount: "30.00" });
  await member.page.goto(`/groups/${id}`);
  await addPayment(member.page, { to: email, amount: "10" });
  await member.context.close();

  // The creator edits the member's payment by keyboard; the form shows the stored values.
  await page.reload();
  await expect(balanceOf(page, member.email)).toContainText("owes €5.00");
  const entry = `${member.email} paid ${email} €10.00`;
  // The link names carry the date as shown, in both languages.
  const named = (name: string) => page.getByRole("link", { name, exact: true });
  const enDate = await paymentItems(page)
    .getByText(/^[A-Z][a-z]{2} \d{1,2}, \d{4}$/)
    .textContent();
  await expect(named(`Edit payment: ${entry}, ${enDate}`)).toHaveText("Edit");
  await expect(named(`Delete payment: ${entry}, ${enDate}`)).toHaveText("Delete");
  await page.context().addCookies([{ name: "NEXT_LOCALE", value: "de", url: page.url() }]);
  await page.reload();
  const deDate = await page
    .getByRole("region", { name: "Zahlungen" })
    .getByText(/^\d{2}\.\d{2}\.\d{4}$/)
    .textContent();
  const deEntry = `${member.email} hat ${email} 10,00 € gezahlt`;
  await expect(named(`Zahlung bearbeiten: ${deEntry}, ${deDate}`)).toHaveText("Bearbeiten");
  await expect(named(`Zahlung löschen: ${deEntry}, ${deDate}`)).toHaveText("Löschen");
  await page.context().addCookies([{ name: "NEXT_LOCALE", value: "en", url: page.url() }]);
  await page.reload();
  await page.getByRole("link", { name: `Edit payment: ${entry}` }).focus();
  await page.keyboard.press("Enter");
  await expect(page.getByRole("heading", { level: 1, name: "Edit payment" })).toBeVisible();
  await expect(page.getByLabel("From").locator("option:checked")).toHaveText(member.email);
  await expect(page.getByLabel("To", { exact: true }).locator("option:checked")).toHaveText(email);
  await expect(page.getByLabel("Amount (EUR)")).toHaveValue("10.00");
  await page.getByLabel("Amount (EUR)").focus();
  await page.keyboard.press("ControlOrMeta+A");
  await page.keyboard.type("15");
  await page.keyboard.press("Enter");

  await expect(page).toHaveURL(`/groups/${id}`);
  const edited = `${member.email} paid ${email} €15.00`;
  await expect(paymentItems(page)).toHaveCount(1);
  await expect(paymentItems(page).first()).toContainText(edited);
  await expect(balanceOf(page, member.email)).toContainText("settled");
  await expect(balanceOf(page, email)).toContainText("settled");
  await expect(activityItems(page).first()).toContainText(`${email} edited a payment: ${edited}`);

  // Delete: a confirm page first; "Back to the group" keeps the payment.
  await page.getByRole("link", { name: `Delete payment: ${edited}` }).click();
  await expect(page.getByRole("heading", { level: 1, name: "Delete this payment?" })).toBeVisible();
  await expect(
    page.getByText(`The payment of €15.00 from ${member.email} to ${email}`),
  ).toBeVisible();
  await page.getByRole("link", { name: "Back to the group" }).click();
  await expect(paymentItems(page)).toHaveCount(1);

  await page.getByRole("link", { name: `Delete payment: ${edited}` }).click();
  await page.getByRole("button", { name: "Delete payment" }).click();
  await expect(page).toHaveURL(`/groups/${id}`);
  await expect(page.getByText("No payments yet.")).toBeVisible();
  await expect(balanceOf(page, member.email)).toContainText("owes €15.00");
  // The four changes, then both members joining.
  await expect(activityItems(page)).toHaveCount(6);
  await expect(activityItems(page).first()).toContainText(`${email} deleted a payment: ${edited}`);
  await expect(activityItems(page).nth(1)).toContainText(`${email} edited a payment: ${edited}`);
  await expect(activityItems(page).nth(2)).toContainText(
    `${member.email} recorded a payment: ${entry}`,
  );
  await expect(activityItems(page).nth(3)).toContainText(`${email} added Dinner`);
  await expect(activityItems(page).nth(4)).toContainText(`${member.email} joined the group`);
  await expect(activityItems(page).nth(5)).toContainText(`${email} joined the group`);
});

test("a party who left stays valid when their payment is edited; no one else may be named", async ({
  page,
  browser,
  extraHTTPHeaders,
}) => {
  const { id, name, email, link } = await newGroup(page);
  const b = await joinedMember(browser, extraHTTPHeaders, link, name);
  const c = await joinedMember(browser, extraHTTPHeaders, link, name);

  // C's user id, read from the form while C is a member.
  await page.goto(`/groups/${id}/payments/new`);
  const cId = await page
    .getByLabel("To", { exact: true })
    .locator("option", { hasText: c.email })
    .getAttribute("value");
  expect(cId).toMatch(/^[0-9a-f-]{36}$/);

  // B pays the creator 8.00 and is paid back, so B is settled; then B and C are removed.
  await b.page.goto(`/groups/${id}`);
  await addPayment(b.page, { to: email, amount: "8" });
  await page.goto(`/groups/${id}`);
  await addPayment(page, { to: b.email, amount: "8" });
  await expect(balanceOf(page, b.email)).toContainText("settled");
  await removeMember(page, b.email);
  await removeMember(page, c.email);
  await b.context.close();
  await c.context.close();

  // B is no longer offered for new payments but stays on their own payment, marked as former.
  await page.goto(`/groups/${id}/payments/new`);
  await expect(page.getByLabel("From").locator("option", { hasText: b.email })).toHaveCount(0);
  await page.goto(`/groups/${id}`);
  const paymentId = await paymentIdOf(page, `${email} paid ${b.email}`);
  const editPath = `/groups/${id}/payments/${paymentId}/edit`;
  await page.goto(editPath);
  const to = page.getByLabel("To", { exact: true });
  await expect(to.locator("option:checked")).toHaveText(`${b.email} (former member)`);
  await expect(to.locator("option", { hasText: c.email })).toHaveCount(0);

  // Saving with B kept works.
  await page.getByLabel("Note (optional)").fill("Cash");
  await page.getByRole("button", { name: "Save changes" }).click();
  await expect(page).toHaveURL(`/groups/${id}`);
  const line = paymentItems(page).filter({ hasText: `${email} paid ${b.email}` });
  await expect(line).toContainText("Cash");

  // Hand-made requests naming C, who left and is not on the payment: the form comes back with an
  // error (200) instead of the redirect after saving (303); the same request with B is saved.
  await page.goto(editPath);
  const fields = await formFields(page, "Save changes");
  const origin = new URL(page.url()).origin;
  const post = (change: Record<string, string>) =>
    page.request.post(editPath, {
      multipart: { ...fields, ...change },
      headers: { origin },
      maxRedirects: 0,
    });
  expect((await post({ to: cId!, note: "To C" })).status()).toBe(200);
  expect((await post({ from: cId!, note: "From C" })).status()).toBe(200);
  await page.goto(`/groups/${id}`);
  // C shows only in the activity (joined, removed), never on a payment or in the money sections.
  for (const region of ["Payments", "Balances", "Settle up", "Members"]) {
    await expect(page.getByRole("region", { name: region }).getByText(c.email)).toHaveCount(0);
  }
  await expect(line).toContainText("Cash");
  expect((await post({ note: "Cash again" })).status()).toBe(303);
  await page.reload();
  await expect(line).toContainText("Cash again");
});

test("non-members and other groups get 404 on the payment edit and delete pages and actions", async ({
  page,
  browser,
  extraHTTPHeaders,
}) => {
  const { id, name, email, link } = await newGroup(page);
  const member = await joinedMember(browser, extraHTTPHeaders, link, name);
  await page.reload();
  await addPayment(page, { to: member.email, amount: "7" });
  await member.context.close();
  const paymentId = await paymentIdOf(page, `${email} paid ${member.email}`);
  const editPath = `/groups/${id}/payments/${paymentId}/edit`;
  const deletePath = `/groups/${id}/payments/${paymentId}/delete`;

  const outsiderContext = await browser.newContext({ extraHTTPHeaders });
  const outsider = await outsiderContext.newPage();
  await signIn(outsider, uniqueEmail());
  for (const path of [editPath, deletePath]) {
    expect((await outsider.goto(path))?.status()).toBe(404);
    await expect(outsider.getByRole("heading", { level: 1, name: "Page not found" })).toBeVisible();
    await expect(outsider.getByText(name)).toHaveCount(0);
    await expect(outsider.getByText(member.email)).toHaveCount(0);
  }

  // The member's own second group: the payment id of the first one is not found there, nor is a
  // malformed id.
  const otherId = await createGroup(page, `Other ${randomUUID().slice(0, 8)}`);
  for (const path of [
    `/groups/${otherId}/payments/${paymentId}/edit`,
    `/groups/${otherId}/payments/${paymentId}/delete`,
    `/groups/${id}/payments/not-an-id/edit`,
    `/groups/${id}/payments/not-an-id/delete`,
  ]) {
    expect((await page.goto(path))?.status()).toBe(404);
  }

  const origin = new URL(page.url()).origin;
  const post = (as: Page, path: string, fields: Record<string, string>) =>
    as.request.post(path, { multipart: fields, headers: { origin }, maxRedirects: 0 });

  // Hand-made edit request: refused for the outsider and with another group's id, then accepted.
  await page.goto(editPath);
  await page.getByLabel("Amount (EUR)").fill("9");
  const editFields = await formFields(page, "Save changes");
  expect((await post(outsider, editPath, editFields)).status()).toBe(404);
  expect((await post(page, editPath, { ...editFields, groupId: otherId })).status()).toBe(404);
  await page.goto(`/groups/${id}`);
  await expect(paymentItems(page).first()).toContainText("€7.00");
  expect((await post(page, editPath, editFields)).status()).toBe(303);
  await page.reload();
  await expect(paymentItems(page).first()).toContainText("€9.00");

  // Hand-made delete request, the same way.
  await page.goto(deletePath);
  const deleteFields = await formFields(page, "Delete payment");
  expect((await post(outsider, deletePath, deleteFields)).status()).toBe(404);
  expect((await post(page, deletePath, { ...deleteFields, groupId: otherId })).status()).toBe(404);
  await page.goto(`/groups/${id}`);
  await expect(paymentItems(page)).toHaveCount(1);
  expect((await post(page, deletePath, deleteFields)).status()).toBe(303);
  await page.reload();
  await expect(paymentItems(page)).toHaveCount(0);
  await outsiderContext.close();
});
