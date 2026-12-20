import { randomUUID } from "node:crypto";
import { readFile } from "node:fs/promises";
import { expect, openAccountMenu, signIn, test, uniqueEmail } from "./auth";
import {
  addExpense,
  addPayment,
  createGroup,
  inviteLink,
  joinedMember,
  removeMember,
} from "./groups";

test("a user downloads their data, with former groups and without other members' emails", async ({
  page,
  browser,
  extraHTTPHeaders,
}) => {
  const email = uniqueEmail();
  await signIn(page, email);

  // A group I created, with another member, an expense and a payment to me.
  const tripName = `Trip ${randomUUID().slice(0, 8)}`;
  const tripId = await createGroup(page, tripName);
  const other = await joinedMember(browser, extraHTTPHeaders, await inviteLink(page), tripName);
  await page.reload();
  await addExpense(page, { description: "Train tickets", amount: "80.00" });
  await other.page.reload();
  await addPayment(other.page, { to: email, amount: "15.00" });

  // A group the other member created, which I join and am removed from.
  const flatName = `Flat ${randomUUID().slice(0, 8)}`;
  const flatId = await createGroup(other.page, flatName);
  await page.goto(await inviteLink(other.page));
  await page.getByRole("button", { name: `Join ${flatName}` }).click();
  await expect(page).toHaveURL(`/groups/${flatId}`);
  await other.page.reload();
  await removeMember(other.page, email);

  // The account page is linked from the header's account menu; its download is reached by keyboard.
  await openAccountMenu(page);
  await page.getByRole("link", { name: "Account", exact: true }).click();
  await expect(page.getByRole("heading", { level: 1, name: "Your account" })).toBeVisible();
  const exportLink = page.getByRole("link", { name: "Export my data" });
  await exportLink.focus();
  await expect(exportLink).toBeFocused();
  const downloading = page.waitForEvent("download");
  await page.keyboard.press("Enter");
  const download = await downloading;
  expect(download.suggestedFilename()).toMatch(/^sharexp-data-\d{4}-\d{2}-\d{2}\.json$/);
  const text = await readFile(await download.path(), "utf8");

  expect(text).toContain(email);
  expect(text).not.toContain(other.email);
  // No email address in the file but mine.
  expect(new Set(text.match(/[\w.+-]+@[\w-]+(\.[\w-]+)+/g))).toEqual(new Set([email]));

  const data = JSON.parse(text);
  expect(data.formatVersion).toBe(1);
  expect(data.account.email).toBe(email);
  const statusOf = (id: string) =>
    data.groups.find((g: { id: string }) => g.id === id)?.membership.status;
  expect(statusOf(tripId)).toBe("member");
  expect(statusOf(flatId)).toBe("removed");
  expect(data.expenses).toEqual([
    expect.objectContaining({
      groupId: tripId,
      description: "Train tickets",
      amountMinor: 8000,
      paidByMe: true,
      myShareMinor: 4000,
    }),
  ]);
  expect(data.payments).toEqual([
    expect.objectContaining({ groupId: tripId, direction: "received", amountMinor: 1500 }),
  ]);
  const activity = data.activity.map((a: { type: string; kind: string; groupId: string }) => [
    a.type,
    a.kind,
    a.groupId,
  ]);
  expect(activity).toContainEqual(["membership", "joined", tripId]);
  expect(activity).toContainEqual(["membership", "joined", flatId]);
  expect(activity).toContainEqual(["expense", "added", tripId]);
  // The other member recorded the payment and removed me: neither is activity I caused.
  expect(activity).toHaveLength(3);

  const response = await page.request.get("/account/export");
  expect(response.status()).toBe(200);
  expect(response.headers()["content-type"]).toBe("application/json; charset=utf-8");
  expect(response.headers()["cache-control"]).toBe("no-store");

  await other.context.close();
});

test("signed out, the account page asks to sign in and the export is not found", async ({
  page,
}) => {
  await page.goto("/account");
  await expect(page).toHaveURL(/\/sign-in\?next=%2Faccount$/);
  const response = await page.request.get("/account/export");
  expect(response.status()).toBe(404);
});
