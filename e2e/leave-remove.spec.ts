import { randomUUID } from "node:crypto";
import type { Page } from "@playwright/test";
import { expect, signIn, test, uniqueEmail } from "./auth";
import { createGroup, inviteLink, joinedMember, removeMember } from "./groups";

const members = (page: Page) => page.getByRole("region", { name: "Members" }).getByRole("listitem");
const notFoundHeading = (page: Page) =>
  page.getByRole("heading", { level: 1, name: "Page not found" });

/** A group created by a freshly signed-in user on `page`. */
async function newGroup(page: Page) {
  await signIn(page, uniqueEmail());
  const name = `Flat ${randomUUID().slice(0, 8)}`;
  const id = await createGroup(page, name);
  return { id, name, link: await inviteLink(page) };
}

test("a member leaves by keyboard after confirming; the group is gone for them", async ({
  page,
  browser,
  extraHTTPHeaders,
}) => {
  const { id, name, link } = await newGroup(page);
  const member = await joinedMember(browser, extraHTTPHeaders, link, name);

  // Keyboard: focus the "Leave group" link, open the confirm page, then confirm with Enter.
  const leave = member.page.getByRole("link", { name: "Leave group" });
  await leave.focus();
  await expect(leave).toBeFocused();
  await member.page.keyboard.press("Enter");
  await expect(
    member.page.getByRole("heading", { level: 1, name: `Leave ${name}?` }),
  ).toBeVisible();
  // Nothing happened yet: going back keeps the membership.
  await member.page.getByRole("link", { name: "Back to the group" }).click();
  await expect(member.page.getByRole("heading", { level: 1, name })).toBeVisible();
  await member.page.goto(`/groups/${id}/leave`);
  const confirm = member.page.getByRole("button", { name: "Leave group" });
  await confirm.focus();
  await member.page.keyboard.press("Enter");

  await expect(member.page).toHaveURL("/");
  await expect(member.page.getByRole("link", { name: new RegExp(name) })).toHaveCount(0);
  const response = await member.page.goto(`/groups/${id}`);
  expect(response?.status()).toBe(404);
  await expect(notFoundHeading(member.page)).toBeVisible();

  await page.reload();
  await expect(members(page)).toHaveCount(1);
  await member.context.close();
});

test("the creator cannot leave and has no leave button", async ({ page }) => {
  const { id } = await newGroup(page);
  await expect(
    page.getByText("You created this group, so you cannot leave it.").first(),
  ).toBeVisible();
  await expect(page.getByRole("link", { name: "Leave group" })).toHaveCount(0);
  await expect(page.getByRole("button", { name: "Leave group" })).toHaveCount(0);
  // Their own row has no remove link either.
  await expect(page.getByRole("link", { name: /^Remove/ })).toHaveCount(0);

  await page.goto(`/groups/${id}/leave`);
  await expect(page.getByRole("heading", { level: 1, name: /^You cannot leave/ })).toBeVisible();
  await expect(page.getByRole("button", { name: "Leave group" })).toHaveCount(0);
});

test("the creator removes a member, who then gets 404 on the page and on group actions", async ({
  page,
  browser,
  extraHTTPHeaders,
}) => {
  const { id, name, link } = await newGroup(page);
  const member = await joinedMember(browser, extraHTTPHeaders, link, name);
  // Only the creator sees remove links.
  await expect(member.page.getByRole("link", { name: /^Remove/ })).toHaveCount(0);
  // The member opens the leave confirm page before being removed, to send its form afterwards.
  await member.page.goto(`/groups/${id}/leave`);
  await expect(member.page.getByRole("button", { name: "Leave group" })).toBeVisible();

  await page.reload();
  await page.getByRole("link", { name: `Remove ${member.email}` }).click();
  await expect(
    page.getByRole("heading", { level: 1, name: `Remove ${member.email} from ${name}?` }),
  ).toBeVisible();
  await page.getByRole("button", { name: "Remove member" }).click();
  await expect(page).toHaveURL(`/groups/${id}`);
  await expect(members(page)).toHaveCount(1);
  await expect(members(page).filter({ hasText: member.email })).toHaveCount(0);

  // The stale form now runs the action for someone who is no longer a member.
  await member.page.getByRole("button", { name: "Leave group" }).click();
  await expect(notFoundHeading(member.page)).toBeVisible();

  for (const path of [`/groups/${id}`, `/groups/${id}/leave`]) {
    const response = await member.page.goto(path);
    expect(response?.status(), path).toBe(404);
    await expect(notFoundHeading(member.page)).toBeVisible();
    await expect(member.page.getByText(name)).toHaveCount(0);
  }
  await member.page.goto("/");
  await expect(member.page.getByRole("link", { name: new RegExp(name) })).toHaveCount(0);
  await member.context.close();
});

test("members other than the creator cannot remove anyone or revoke the link", async ({
  page,
  browser,
  extraHTTPHeaders,
}) => {
  const { id, name, link } = await newGroup(page);
  const member = await joinedMember(browser, extraHTTPHeaders, link, name);
  const { removeHref, otherEmail } = await (async () => {
    const other = await joinedMember(browser, extraHTTPHeaders, link, name);
    await page.reload();
    const href = await page
      .getByRole("link", { name: `Remove ${other.email}` })
      .getAttribute("href");
    await other.context.close();
    return { removeHref: href, otherEmail: other.email };
  })();
  expect(removeHref).toMatch(/\/members\/[0-9a-f-]{36}\/remove$/);

  // A member cannot open the remove confirm page for anyone.
  const response = await member.page.goto(removeHref!);
  expect(response?.status()).toBe(404);

  /** The fields of the creator's form with the given submit button, to post by hand. */
  const formFields = (button: string) =>
    page
      .locator("form")
      .filter({ has: page.getByRole("button", { name: button }) })
      .evaluate((form) =>
        Object.fromEntries(
          [...new FormData(form as HTMLFormElement)].map(([key, value]) => [key, String(value)]),
        ),
      );
  const origin = new URL(page.url()).origin;
  const post = (as: Page, path: string, fields: Record<string, string>) =>
    as.request.post(path, { multipart: fields, headers: { origin }, maxRedirects: 0 });

  // A hand-made remove request: the creator's confirm form, posted with the member's cookies.
  await page.goto(removeHref!);
  const removeFields = await formFields("Remove member");
  const remove = (as: Page) => post(as, removeHref!, removeFields);

  expect((await remove(member.page)).status()).toBeGreaterThanOrEqual(400);
  await page.goto(`/groups/${id}`);
  await expect(members(page)).toHaveCount(3);
  await expect(members(page).filter({ hasText: otherEmail })).toHaveCount(1);
  expect(await inviteLink(page)).toBe(link);

  // The same request from the creator does remove, so the request above did reach the action.
  expect((await remove(page)).status()).toBe(303);
  await page.reload();
  await expect(members(page)).toHaveCount(2);
  await expect(members(page).filter({ hasText: otherEmail })).toHaveCount(0);
  const newLink = await inviteLink(page);

  // A hand-made revoke request: the fields of the creator's form, posted with the member's cookies.
  const revokeFields = await formFields("Revoke link");
  const revoke = (as: Page) => post(as, `/groups/${id}`, revokeFields);

  expect((await revoke(member.page)).status()).toBeGreaterThanOrEqual(400);
  await page.reload();
  expect(await inviteLink(page)).toBe(newLink);

  // The same request from the creator does revoke, so the request above did reach the action.
  expect((await revoke(page)).status()).toBe(303);
  await page.reload();
  expect(await inviteLink(page)).not.toBe(newLink);
  await member.context.close();
});

test("a removed member cannot rejoin with the old link, only with the new one", async ({
  page,
  browser,
  extraHTTPHeaders,
}) => {
  const { id, name, link } = await newGroup(page);
  const member = await joinedMember(browser, extraHTTPHeaders, link, name);
  const invalid = member.page.getByRole("heading", {
    level: 1,
    name: "This invite link is not valid",
  });
  await page.reload();
  const removeHref = await page
    .getByRole("link", { name: `Remove ${member.email}` })
    .getAttribute("href");
  const secondTab = await page.context().newPage();
  await secondTab.goto(removeHref!);
  await expect(
    secondTab.getByText("people who have not joined yet need the new one"),
  ).toBeVisible();

  await removeMember(page, member.email);
  const newLink = await inviteLink(page);
  expect(newLink).not.toBe(link);

  // Sent again from the second tab, the removal finds no member and leaves the new link alone.
  await secondTab.getByRole("button", { name: "Remove member" }).click();
  await expect(notFoundHeading(secondTab)).toBeVisible();
  await page.reload();
  expect(await inviteLink(page)).toBe(newLink);

  await member.page.goto(link);
  await expect(invalid).toBeVisible();
  await member.page.goto(newLink);
  await member.page.getByRole("button", { name: `Join ${name}` }).click();
  await expect(member.page).toHaveURL(`/groups/${id}`);
  await page.reload();
  await expect(members(page)).toHaveCount(2);
  await member.context.close();
});

test("leaving a group and deleting an account keep the invite link", async ({
  page,
  browser,
  extraHTTPHeaders,
}) => {
  const { id, name, link } = await newGroup(page);
  const leaver = await joinedMember(browser, extraHTTPHeaders, link, name);
  const deleter = await joinedMember(browser, extraHTTPHeaders, link, name);

  await leaver.page.goto(`/groups/${id}/leave`);
  await leaver.page.getByRole("button", { name: "Leave group" }).click();
  await expect(leaver.page).toHaveURL("/");
  await deleter.page.goto("/account/delete");
  await deleter.page.getByRole("button", { name: "Delete my account" }).click();
  await expect(deleter.page).toHaveURL("/");

  await page.reload();
  await expect(members(page)).toHaveCount(1);
  expect(await inviteLink(page)).toBe(link);
  await leaver.context.close();
  await deleter.context.close();
});
