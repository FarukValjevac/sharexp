import { randomUUID } from "node:crypto";
import type { Page } from "@playwright/test";
import { accountMenu, expect, openAccountMenu, signIn, test, uniqueEmail } from "./auth";
import {
  addExpense,
  addPayment,
  createGroup,
  inviteLink,
  joinedMember,
  removeMember,
} from "./groups";

/** The balances section's line for `email` on the group page that is open. */
const balanceLine = (page: Page, email: string) =>
  page.getByRole("region", { name: "Balances" }).getByRole("listitem").filter({ hasText: email });

test("a creator deletes their account after settling up; the group keeps their history", async ({
  page,
  browser,
  extraHTTPHeaders,
}) => {
  const email = `${randomUUID()}@example.test`;
  await signIn(page, email);
  const name = `Cabin ${randomUUID().slice(0, 8)}`;
  const groupId = await createGroup(page, name);
  const link = await inviteLink(page);
  const bea = await joinedMember(browser, extraHTTPHeaders, link, name);
  const cem = await joinedMember(browser, extraHTTPHeaders, link, name);

  // I pay 90.00 for all three: I am owed 60.00.
  await page.reload();
  await addExpense(page, { description: "Firewood", amount: "90.00" });

  // Refused while my balance is not zero: the page names the group and the amount.
  await openAccountMenu(page);
  await page.getByRole("link", { name: "Account", exact: true }).click();
  await page.getByRole("link", { name: "Delete my account" }).click();
  await expect(
    page.getByRole("heading", { level: 1, name: "You cannot delete your account yet" }),
  ).toBeVisible();
  await expect(page.getByRole("listitem").filter({ hasText: name })).toContainText(
    "you are owed €60.00",
  );
  await expect(page.getByRole("button", { name: "Delete my account" })).toHaveCount(0);

  // Both pay me back; Cem also pays Bea 10.00, so they keep balances between them.
  await bea.page.reload();
  await addPayment(bea.page, { to: email, amount: "30.00" });
  await cem.page.reload();
  await addPayment(cem.page, { to: email, amount: "30.00" });
  await addPayment(cem.page, { to: bea.email, amount: "10.00" });
  await bea.page.reload();
  await expect(balanceLine(bea.page, bea.email)).toContainText("owes €10.00");
  await expect(balanceLine(bea.page, cem.email)).toContainText("is owed €10.00");

  await page.reload();
  await expect(page.getByRole("heading", { level: 1, name: "Delete your account?" })).toBeVisible();
  await page.getByRole("button", { name: "Delete my account" }).click();
  await expect(page).toHaveURL("/");
  await expect(accountMenu(page)).toHaveCount(0);

  // Bea joined first, so she is the creator now; the others' balances did not change.
  await bea.page.reload();
  const members = bea.page.getByRole("region", { name: "Members" });
  await expect(members.getByRole("listitem").filter({ hasText: bea.email })).toContainText(
    "Creator",
  );
  await expect(members).not.toContainText(email);
  await expect(balanceLine(bea.page, bea.email)).toContainText("owes €10.00");
  await expect(balanceLine(bea.page, cem.email)).toContainText("is owed €10.00");
  await expect(bea.page.getByText("Paid by Deleted member")).toBeVisible();
  await expect(
    bea.page
      .getByRole("region", { name: "Payments" })
      .getByText(`${bea.email} paid Deleted member €30.00`),
  ).toBeVisible();
  await expect(bea.page.getByText("Deleted member left the group")).toBeVisible();
  await expect(bea.page.locator("main")).not.toContainText(email);

  // The search filters and the CSV export show the label too, never the old address.
  await bea.page.goto(`/groups/${groupId}/expenses`);
  await expect(bea.page.getByLabel("Paid by").locator("option")).toContainText(["Deleted member"]);
  const csv = await (await bea.page.request.get(`/groups/${groupId}/export.csv`)).text();
  expect(csv).toContain("Deleted member");
  expect(csv).not.toContain(email);

  // In German the label is translated.
  await bea.context.addCookies([
    { name: "NEXT_LOCALE", value: "de", url: new URL(bea.page.url()).origin },
  ]);
  await bea.page.goto(`/groups/${groupId}`);
  await expect(bea.page.getByText("Bezahlt von Gelöschtes Mitglied")).toBeVisible();
  await bea.context.clearCookies({ name: "NEXT_LOCALE" });

  // The new creator can revoke the invite link and remove members.
  await bea.page.goto(`/groups/${groupId}`);
  await bea.page.getByRole("button", { name: "Revoke link" }).click();
  await expect(bea.page.getByLabel("Invite link")).not.toHaveValue(link);
  await removeMember(bea.page, cem.email);

  // Signing in again with the same address starts a new, empty account.
  await signIn(page, email);
  await expect(page.getByText(name)).toHaveCount(0);
  const response = await page.request.get(`/groups/${groupId}`);
  expect(response.status()).toBe(404);

  await bea.context.close();
  await cem.context.close();
});

test("a removed member with an open balance deletes their account; the group settles it", async ({
  page,
  browser,
  extraHTTPHeaders,
}) => {
  const email = uniqueEmail();
  await signIn(page, email);
  const left = `Flat ${randomUUID().slice(0, 8)}`;
  const groupId = await createGroup(page, left, "EUR");
  const member = await joinedMember(browser, extraHTTPHeaders, await inviteLink(page), left);
  await page.reload();
  await addExpense(page, { description: "Dinner", amount: "30.00" });
  await removeMember(page, member.email);

  // A group they are in still blocks, and only that one is listed as what to settle.
  const current = `Trip ${randomUUID().slice(0, 8)}`;
  await createGroup(member.page, current, "EUR");
  const other = await joinedMember(
    browser,
    extraHTTPHeaders,
    await inviteLink(member.page),
    current,
  );
  await member.page.reload();
  await addExpense(member.page, { description: "Taxi", amount: "20.00" });
  await member.page.goto("/account/delete");
  await expect(
    member.page.getByRole("heading", { level: 1, name: "You cannot delete your account yet" }),
  ).toBeVisible();
  const lines = member.page.locator("main").getByRole("listitem");
  await expect(lines).toHaveText([`${current}: you are owed €10.00`]);
  await other.page.reload();
  await addPayment(other.page, { to: member.email, amount: "10.00" });
  await other.context.close();

  // Settled there, the page names the former group and what happens to the balance.
  await member.context.addCookies([
    { name: "NEXT_LOCALE", value: "de", url: new URL(member.page.url()).origin },
  ]);
  await member.page.reload();
  await expect(lines).toHaveText([/^Flat .+: du schuldest 15,00\s€$/]);
  await expect(member.page.getByText("bleibt in der Gruppe unter")).toBeVisible();
  await member.context.clearCookies({ name: "NEXT_LOCALE" });
  await member.page.reload();
  await expect(lines).toHaveText([`${left}: you owe €15.00`]);
  await expect(member.page.getByText("It stays in the group under")).toBeVisible();
  await expect(member.page.getByText("you cannot follow it up in the app")).toBeVisible();
  await member.page.getByRole("button", { name: "Delete my account" }).click();
  await expect(member.page).toHaveURL("/");
  await expect(accountMenu(member.page)).toHaveCount(0);
  await member.context.close();

  // The group shows the same balances, under "Deleted member" only.
  await page.goto(`/groups/${groupId}`);
  await expect(balanceLine(page, email)).toContainText("is owed €15.00");
  await expect(balanceLine(page, "Deleted member")).toContainText("owes €15.00");
  await expect(balanceLine(page, "Deleted member")).not.toContainText("former member");
  await expect(page.locator("main")).not.toContainText(member.email);

  // The rest of the group settles it: a part by hand, the rest as suggested.
  await addPayment(page, { from: "Deleted member", to: email, amount: "5.00" });
  await page
    .getByRole("link", { name: `Mark as paid: Deleted member pays ${email} €10.00` })
    .click();
  await page.getByRole("button", { name: "Mark as paid" }).click();
  await expect(page).toHaveURL(`/groups/${groupId}`);
  await expect(page.getByText("Everyone is settled.")).toBeVisible();
  await expect(balanceLine(page, email)).toContainText("settled");
  await expect(balanceLine(page, "Deleted member")).toHaveCount(0);
});

test("signed out, the delete page asks to sign in", async ({ page }) => {
  await page.goto("/account/delete");
  await expect(page).toHaveURL(/\/sign-in\?next=%2Faccount%2Fdelete$/);
});
