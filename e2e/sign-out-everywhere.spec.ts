import type { Browser, Page } from "@playwright/test";
import { accountMenu, expect, signIn, signOut, test, uniqueEmail } from "./auth";

const everywhere = (page: Page) => page.getByRole("button", { name: "Sign out everywhere" });

/** Another browser with `email` signed in, open on the account page. */
async function signedInBrowser(
  browser: Browser,
  extraHTTPHeaders: Record<string, string> | undefined,
  email: string,
): Promise<Page> {
  const page = await (await browser.newContext({ extraHTTPHeaders })).newPage();
  await signIn(page, email);
  await page.goto("/account");
  return page;
}

async function expectSignedIn(page: Page, email: string): Promise<void> {
  await page.goto("/account");
  await expect(page).toHaveURL("/account");
  await expect(page.getByRole("main").getByText(email)).toBeVisible();
}

async function expectSignedOut(page: Page): Promise<void> {
  await page.goto("/account");
  await expect(page).toHaveURL("/sign-in?next=%2Faccount");
  await expect(accountMenu(page)).toHaveCount(0);
}

test("signing out everywhere ends every session of the user and nobody else's", async ({
  page,
  browser,
  extraHTTPHeaders,
}) => {
  const email = uniqueEmail();
  const otherEmail = uniqueEmail();
  await signIn(page, email);
  const second = await signedInBrowser(browser, extraHTTPHeaders, email);
  const other = await signedInBrowser(browser, extraHTTPHeaders, otherEmail);

  await page.goto("/account");
  await expect(page.getByText("Signs you out on all devices, including this one.")).toBeVisible();
  await everywhere(page).focus();
  await expect(everywhere(page)).toBeFocused();
  await page.keyboard.press("Enter");
  await expect(page).toHaveURL("/sign-in");
  expect((await page.context().cookies()).map((cookie) => cookie.name)).not.toContain(
    "sharexp_session",
  );
  await expectSignedOut(page);

  // The second browser still shows the account page: pressing the button there now is harmless.
  await everywhere(second).click();
  await expect(second).toHaveURL("/sign-in?next=%2Faccount");
  await expectSignedOut(second);

  await expectSignedIn(other, otherEmail);
  await signIn(page, email);
  await expectSignedIn(page, email);
});

test("signing out everywhere works without JavaScript and changes nothing when signed out", async ({
  page,
  browser,
  extraHTTPHeaders,
  baseURL,
}) => {
  const email = uniqueEmail();
  await signIn(page, email);
  const plain = await browser.newContext({
    extraHTTPHeaders,
    javaScriptEnabled: false,
    storageState: await page.context().storageState(),
  });
  const plainPage = await plain.newPage();
  await plainPage.goto("/account");
  const fields = await everywhere(plainPage)
    .locator("xpath=ancestor::form")
    .locator("input")
    .evaluateAll((inputs) =>
      Object.fromEntries((inputs as HTMLInputElement[]).map((input) => [input.name, input.value])),
    );

  // The same request without a session cookie leads to sign-in and leaves the session alone.
  const signedOut = await browser.newContext({ extraHTTPHeaders });
  const refused = await signedOut.request.post("/account", {
    multipart: fields,
    headers: { origin: new URL(baseURL!).origin },
    maxRedirects: 0,
  });
  expect(refused.status()).toBe(303);
  expect(refused.headers().location).toBe("/sign-in?next=%2Faccount");
  await expectSignedIn(page, email);

  await everywhere(plainPage).click();
  await expect(plainPage).toHaveURL("/sign-in");
  await expectSignedOut(page);
});

test("the normal sign-out ends only the session of this browser", async ({
  page,
  browser,
  extraHTTPHeaders,
}) => {
  const email = uniqueEmail();
  await signIn(page, email);
  const second = await signedInBrowser(browser, extraHTTPHeaders, email);
  await signOut(second);
  await expectSignedOut(second);
  await expectSignedIn(page, email);
});
