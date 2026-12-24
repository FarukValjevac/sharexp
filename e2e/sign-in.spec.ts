import { randomBytes } from "node:crypto";
import type { Browser, Page } from "@playwright/test";
import {
  accountMenu,
  expect,
  randomIp,
  requestLink,
  signIn,
  signOut,
  test,
  uniqueEmail,
} from "./auth";
import { connect } from "./db";
import { latestLinkFor } from "./mail";

test("signs in through the mailed link and returns to the next path", async ({ page }) => {
  const email = uniqueEmail();
  await page.goto("/sign-in?next=%2F%3Ffrom%3Dmail");
  const link = await requestLink(page, email);
  expect(new URL(link).pathname).toBe("/sign-in/verify");

  // Opening the link alone does not sign in; the button does.
  await page.goto(link);
  await expect(page.getByRole("heading", { level: 1, name: "Sign in to sharexp" })).toBeVisible();
  await expect(accountMenu(page)).toHaveCount(0);
  await page.getByRole("button", { name: "Sign in" }).click();

  await expect(page).toHaveURL("/?from=mail");
  await expect(page.getByText(email)).toBeVisible();
  await page.reload();
  await expect(accountMenu(page)).toBeVisible();
});

test("signs in without the next path when the stored one cannot be decrypted", async ({ page }) => {
  const sql = connect();
  try {
    // A path from before they were encrypted, and one encrypted with another key.
    for (const stored of ["/account", randomBytes(36).toString("base64")]) {
      const email = uniqueEmail();
      await page.goto("/sign-in?next=%2Faccount");
      const link = await requestLink(page, email);
      const rows = await sql`
        update login_tokens set next = ${stored} where email = ${email} returning id`;
      expect(rows).toHaveLength(1);
      await page.goto(link);
      await page.getByRole("button", { name: "Sign in" }).click();
      await expect(accountMenu(page)).toBeVisible();
      await expect(page).toHaveURL("/");
      await signOut(page);
    }
  } finally {
    await sql.end();
  }
});

test("shows the same page for a known and an unknown address", async ({ page }) => {
  const known = uniqueEmail();
  await signIn(page, known);
  await signOut(page);

  for (const email of [known, uniqueEmail()]) {
    await page.goto("/sign-in");
    await requestLink(page, email);
    await expect(page).toHaveURL("/sign-in/check-email");
  }
});

/** Requests 5 links for `email` from a client address of its own, then expects the sixth to be refused. */
async function useUpLinks(browser: Browser, email: string): Promise<void> {
  const context = await browser.newContext({
    extraHTTPHeaders: { "x-forwarded-for": randomIp() },
  });
  const page = await context.newPage();
  for (let i = 0; i < 5; i++) {
    await page.goto("/sign-in");
    await submitEmail(page, email);
    await expect(page.getByRole("heading", { level: 1, name: "Check your email" })).toBeVisible();
  }
  await page.goto("/sign-in");
  await expectEmailLimit(page, email);
  await context.close();
}

async function submitEmail(page: Page, email: string): Promise<void> {
  await page.getByLabel("Email").fill(email);
  await page.getByRole("button", { name: "Send sign-in link" }).click();
}

async function expectEmailLimit(page: Page, email: string): Promise<void> {
  await submitEmail(page, email);
  await expect(page.getByLabel("Email")).toHaveAccessibleDescription(
    "Too many sign-in links were requested for this email address. Use the link in the latest mail.",
  );
}

test("someone else using up their links for my address does not stop my own request", async ({
  page,
  browser,
}) => {
  const email = uniqueEmail();
  await useUpLinks(browser, email);

  await signIn(page, email);
});

test("at the limit for an address from everywhere the latest mailed link still works", async ({
  page,
  browser,
}) => {
  const email = uniqueEmail();
  await Promise.all([1, 2, 3, 4].map(() => useUpLinks(browser, email)));

  await page.goto("/sign-in");
  await expectEmailLimit(page, email);

  await page.goto(await latestLinkFor(email));
  await page.getByRole("button", { name: "Sign in" }).click();
  await expect(accountMenu(page)).toBeVisible();
});

test("points at the local mail catcher while mail goes to this machine", async ({ page }) => {
  // The e2e server sends to the catcher on localhost, so the hint is shown.
  await page.goto("/sign-in");
  await requestLink(page, uniqueEmail());
  await expect(page).toHaveURL("/sign-in/check-email");
  await expect(page.getByText("Open the local mail catcher at")).toBeVisible();
  const link = page.getByRole("link", { name: /^http:\/\/localhost:\d+\/?$/ });
  await expect(link).toBeVisible();
  await expect(link).toHaveAttribute("href", (await link.textContent()) ?? "");
});

test("shows an error next to the field for an invalid address", async ({ page }) => {
  await page.goto("/sign-in");
  await page.getByLabel("Email").fill("not-an-email");
  await page.getByRole("button", { name: "Send sign-in link" }).click();

  const field = page.getByLabel("Email");
  await expect(field).toHaveAccessibleDescription("Enter a valid email address.");
  await expect(field).toHaveAttribute("aria-invalid", "true");
  await expect(field).toHaveValue("not-an-email");
});

test("refuses a link that was already used", async ({ page, browser }) => {
  const email = uniqueEmail();
  await page.goto("/sign-in");
  const link = await requestLink(page, email);
  await page.goto(link);
  await page.getByRole("button", { name: "Sign in" }).click();
  await expect(accountMenu(page)).toBeVisible();

  const other = await browser.newPage();
  await other.goto(link);
  await other.getByRole("button", { name: "Sign in" }).click();
  await expect(
    other.getByRole("heading", { level: 1, name: "This sign-in link does not work" }),
  ).toBeVisible();
  await expect(other.getByText("The link was already used.")).toBeVisible();
  await expect(accountMenu(other)).toHaveCount(0);
  await other.close();
});

test("refuses an unknown or malformed link", async ({ page }) => {
  await page.goto(`/sign-in/verify?token=${randomBytes(32).toString("base64url")}`);
  await page.getByRole("button", { name: "Sign in" }).click();
  await expect(page.getByText("The link is not valid.")).toBeVisible();
  await expect(accountMenu(page)).toHaveCount(0);

  await page.goto("/sign-in/verify?token=short");
  await expect(
    page.getByRole("heading", { level: 1, name: "This sign-in link does not work" }),
  ).toBeVisible();
  await expect(page.getByRole("button", { name: "Sign in" })).toHaveCount(0);
});

test("signing out ends the session, also for a copy of the old cookie", async ({ page }) => {
  await signIn(page, uniqueEmail());
  const session = (await page.context().cookies()).find((c) => c.name === "sharexp_session");
  expect(session).toMatchObject({ httpOnly: true, sameSite: "Lax", path: "/" });

  await signOut(page);
  expect((await page.context().cookies()).map((c) => c.name)).not.toContain("sharexp_session");

  // The session row is gone, so replaying the old cookie does not sign in again.
  await page.context().addCookies([session!]);
  await page.reload();
  await expect(accountMenu(page)).toHaveCount(0);
});

test("signing in as someone else ends the session that was open", async ({
  page,
  browser,
  extraHTTPHeaders,
}) => {
  await signIn(page, uniqueEmail());
  const first = (await page.context().cookies()).find((c) => c.name === "sharexp_session");

  // A signed-in browser cannot open the sign-in form, so request the second link elsewhere.
  const second = uniqueEmail();
  const context = await browser.newContext({ extraHTTPHeaders });
  const requester = await context.newPage();
  await requester.goto("/sign-in");
  const link = await requestLink(requester, second);
  await context.close();

  await page.goto(link);
  await page.getByRole("button", { name: "Sign in" }).click();
  await expect(page.getByText(second)).toBeVisible();

  const replay = await browser.newContext({ extraHTTPHeaders });
  await replay.addCookies([first!]);
  const old = await replay.newPage();
  await old.goto("/");
  await expect(old.getByRole("link", { name: "Sign in" })).toBeVisible();
  await expect(accountMenu(old)).toHaveCount(0);
  await replay.close();
});

test("signs in and out by keyboard", async ({ page }) => {
  const email = uniqueEmail();
  await page.goto("/sign-in");

  // Header controls come first: the logo link, language, theme, then the email field.
  for (let i = 0; i < 4; i++) await page.keyboard.press("Tab");
  await expect(page.getByLabel("Email")).toBeFocused();
  await page.keyboard.type(email);
  await page.keyboard.press("Enter");
  await expect(page.getByRole("heading", { level: 1, name: "Check your email" })).toBeVisible();

  await page.goto(await latestLinkFor(email));
  const confirm = page.getByRole("button", { name: "Sign in" });
  for (let i = 0; i < 4; i++) await page.keyboard.press("Tab");
  await expect(confirm).toBeFocused();
  await page.keyboard.press("Enter");
  await expect(page.getByText(email)).toBeVisible();

  // After the client-side redirect the Tab start point is not the top of the page, so tab until the
  // account menu has focus (at most once round the page's controls), open it with Enter and tab to
  // "Sign out", the menu's last control.
  const menu = accountMenu(page);
  for (let i = 0; i < 30; i++) {
    await page.keyboard.press("Tab");
    if (await menu.evaluate((el) => el === document.activeElement)) break;
  }
  await expect(menu).toBeFocused();
  await page.keyboard.press("Enter");
  await expect(menu).toHaveAttribute("aria-expanded", "true");
  const signOutButton = page.getByRole("button", { name: "Sign out" });
  for (let i = 0; i < 4; i++) await page.keyboard.press("Tab");
  await expect(signOutButton).toBeFocused();
  await page.keyboard.press("Space");
  await expect(page.getByRole("link", { name: "Sign in" })).toBeVisible();
});

test("the account menu opens by keyboard and closes with Escape", async ({ page }) => {
  await signIn(page, uniqueEmail());
  const menu = accountMenu(page);
  await menu.focus();
  await page.keyboard.press("Enter");
  await expect(menu).toHaveAttribute("aria-expanded", "true");
  for (const control of [
    page.getByRole("link", { name: "Account", exact: true }),
    page.getByRole("button", { name: "Switch language to Deutsch" }),
    page.getByRole("button", { name: "Dark mode" }),
    page.getByRole("button", { name: "Sign out" }),
  ]) {
    await expect(control).toBeVisible();
  }

  await page.keyboard.press("Tab");
  await expect(page.getByRole("link", { name: "Account", exact: true })).toBeFocused();
  await page.keyboard.press("Escape");
  await expect(menu).toHaveAttribute("aria-expanded", "false");
  await expect(menu).toBeFocused();
  await expect(page.getByRole("button", { name: "Sign out" })).toBeHidden();
});
