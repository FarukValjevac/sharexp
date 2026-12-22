import { randomUUID } from "node:crypto";
import type { Page } from "@playwright/test";
import { expect, signIn, test, uniqueEmail } from "./auth";
import { addExpense, createGroup, inviteLink, joinedMember, removeMember } from "./groups";

const balanceOf = (page: Page, email: string) =>
  page.getByRole("region", { name: "Balances" }).getByRole("listitem").filter({ hasText: email });
const notFoundHeading = (page: Page) =>
  page.getByRole("heading", { level: 1, name: "Page not found" });

/** A EUR group created by a freshly signed-in user on `page`. */
async function newGroup(page: Page) {
  const email = uniqueEmail();
  await signIn(page, email);
  const name = `Flat ${randomUUID().slice(0, 8)}`;
  const id = await createGroup(page, name, "EUR");
  return { id, name, email, link: await inviteLink(page) };
}

test("balances follow the split; a former member's balance stays, marked", async ({
  page,
  browser,
  extraHTTPHeaders,
}) => {
  const { name, email, link } = await newGroup(page);
  const b = await joinedMember(browser, extraHTTPHeaders, link, name);
  const c = await joinedMember(browser, extraHTTPHeaders, link, name);
  await page.reload();
  for (const person of [email, b.email, c.email]) {
    await expect(balanceOf(page, person)).toContainText("settled");
  }

  // 30.00 paid by the creator, split evenly among all three.
  await addExpense(page, { description: "Dinner", amount: "30.00" });
  await expect(balanceOf(page, email)).toContainText("is owed €20.00");
  await expect(balanceOf(page, b.email)).toContainText("owes €10.00");
  await expect(balanceOf(page, c.email)).toContainText("owes €10.00");
  await expect(balanceOf(page, c.email)).not.toContainText("former member");

  // The same numbers for the member who owes.
  await b.page.reload();
  await expect(balanceOf(b.page, b.email)).toContainText("owes €10.00");
  await expect(balanceOf(b.page, email)).toContainText("is owed €20.00");

  // Removing a member with a balance is allowed; their balance stays, marked as a former member.
  await removeMember(page, c.email);
  await expect(balanceOf(page, c.email)).toContainText("former member");
  await expect(balanceOf(page, c.email)).toContainText("owes €10.00");
  await b.context.close();
  await c.context.close();
});

test("the start page shows my balance in each of my groups", async ({
  page,
  browser,
  extraHTTPHeaders,
}) => {
  const { id, name, link } = await newGroup(page);
  const b = await joinedMember(browser, extraHTTPHeaders, link, name);
  const groupCard = (on: Page) => on.getByRole("link", { name: new RegExp(name) });

  await page.goto("/");
  await expect(groupCard(page)).toContainText("settled up");

  await page.goto(`/groups/${id}`);
  await addExpense(page, { description: "Tickets", amount: "30.00" });
  await page.goto("/");
  await expect(groupCard(page)).toContainText("+€15.00");
  await expect(groupCard(page)).toContainText("you are owed");
  await b.page.goto("/");
  await expect(groupCard(b.page)).toContainText("-€15.00");
  await expect(groupCard(b.page)).toContainText("you owe");
  await b.context.close();
});

test("a member with a balance cannot leave until it is zero again", async ({
  page,
  browser,
  extraHTTPHeaders,
}) => {
  const { id, name, link } = await newGroup(page);
  const member = await joinedMember(browser, extraHTTPHeaders, link, name);

  // While still settled, the member keeps the leave form's fields to post by hand later.
  const leavePath = `/groups/${id}/leave`;
  await member.page.goto(leavePath);
  const leaveFields = await member.page
    .locator("form")
    .filter({ has: member.page.getByRole("button", { name: "Leave group" }) })
    .evaluate((form) =>
      Object.fromEntries(
        [...new FormData(form as HTMLFormElement)].map(([key, value]) => [key, String(value)]),
      ),
    );
  const origin = new URL(member.page.url()).origin;
  const leave = () =>
    member.page.request.post(leavePath, {
      multipart: leaveFields,
      headers: { origin },
      maxRedirects: 0,
    });

  await page.reload();
  await addExpense(page, { description: "Groceries", amount: "30.00" });

  // The group page says what they owe and has no leave link.
  await member.page.goto(`/groups/${id}`);
  const refusal = "You owe €15.00. You can leave once your balance is zero.";
  await expect(member.page.getByText(refusal)).toBeVisible();
  await expect(member.page.getByRole("link", { name: "Leave group" })).toHaveCount(0);

  // The confirm page refuses too, without a button.
  await member.page.goto(leavePath);
  await expect(
    member.page.getByRole("heading", { level: 1, name: `You cannot leave ${name}` }),
  ).toBeVisible();
  await expect(member.page.getByText(refusal)).toBeVisible();
  await expect(member.page.getByRole("button", { name: "Leave group" })).toHaveCount(0);

  // A hand-made leave request goes back to the refusal, and the member stays.
  const refused = await leave();
  expect(refused.status()).toBe(303);
  expect(refused.headers()["location"]).toMatch(new RegExp(`${leavePath}$`));
  expect((await member.page.goto(`/groups/${id}`))?.status()).toBe(200);

  // The payer's page shows the same debt.
  await page.reload();
  await expect(balanceOf(page, member.email)).toContainText("owes €15.00");

  // Deleting the expense makes the balance zero again; the same request now leaves the group.
  await page.getByRole("link", { name: "Delete Groceries" }).click();
  await page.getByRole("button", { name: "Delete expense" }).click();
  await expect(page).toHaveURL(`/groups/${id}`);
  await expect(balanceOf(page, member.email)).toContainText("settled");

  const left = await leave();
  expect(left.status()).toBe(303);
  expect(left.headers()["location"]).not.toContain(leavePath);
  const response = await member.page.goto(`/groups/${id}`);
  expect(response?.status()).toBe(404);
  await expect(notFoundHeading(member.page)).toBeVisible();
  await member.context.close();
});

test("a member who is owed money cannot leave either", async ({
  page,
  browser,
  extraHTTPHeaders,
}) => {
  const { id, name, link } = await newGroup(page);
  const member = await joinedMember(browser, extraHTTPHeaders, link, name);

  // The member pays 10.00, split evenly with the creator: they are owed 5.00.
  await addExpense(member.page, { description: "Coffee", amount: "10.00" });
  await member.page.goto(`/groups/${id}/leave`);
  await expect(
    member.page.getByText("You are owed €5.00. You can leave once your balance is zero."),
  ).toBeVisible();
  await expect(member.page.getByRole("button", { name: "Leave group" })).toHaveCount(0);
  await member.context.close();
});
