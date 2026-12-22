import AxeBuilder from "@axe-core/playwright";
import type { BrowserContext, Page } from "@playwright/test";
import { expect, signIn, test, uniqueEmail } from "./auth";
import { addExpense, addPayment, createGroup, inviteLink, joinedMember } from "./groups";

// CI shards take the spec files in alphabetical order and count tests, not seconds. These slow tests sit in the last
// file, next to the short ones, which keeps the shards about equally long.
test.describe.configure({ mode: "parallel" });

const WCAG_TAGS = ["wcag2a", "wcag2aa", "wcag21a", "wcag21aa"];
const LOCALES = ["en", "de"] as const;
const THEMES = ["light", "dark"] as const;

/** The path a link on the page that is open points to. */
async function hrefOf(page: Page, name: string | RegExp): Promise<string> {
  const href = await page
    .getByRole("link", { name })
    .first()
    .getAttribute("href", { timeout: 10_000 });
  expect(href, `link ${name}`).toBeTruthy();
  return href!;
}

/** Phone and desktop widths a page must fit without scrolling sideways. */
const WIDTHS = [375, 1440];

/** One line per width at which the open page scrolls horizontally; the viewport is restored after. */
async function overflowAt(page: Page, where: string): Promise<string[]> {
  const original = page.viewportSize();
  const found: string[] = [];
  for (const width of WIDTHS) {
    await page.setViewportSize({ width, height: original?.height ?? 800 });
    const { scrollWidth, innerWidth } = await page.evaluate(() => ({
      scrollWidth: document.documentElement.scrollWidth,
      innerWidth: window.innerWidth,
    }));
    if (scrollWidth > innerWidth) {
      found.push(`${where}: scrolls horizontally at ${width} px (${scrollWidth} > ${innerWidth})`);
    }
  }
  if (original) await page.setViewportSize(original);
  return found;
}

type Look = { locale: (typeof LOCALES)[number]; theme: (typeof THEMES)[number] };

/** Runs axe on every path in one locale and theme; returns one line per violation. */
async function violationsOn(
  context: BrowserContext,
  paths: string[],
  { locale, theme }: Look,
): Promise<string[]> {
  const page = await context.newPage();
  const found: string[] = [];
  const origin = new URL(test.info().project.use.baseURL!).origin;
  await context.addCookies([{ name: "NEXT_LOCALE", value: locale, url: origin }]);
  await page.emulateMedia({ colorScheme: theme });
  for (const path of paths) {
    await page.goto(path);
    await expect(page.locator("html")).toHaveAttribute("lang", locale);
    await expect(page.locator("html")).toHaveClass(new RegExp(`\\b${theme}\\b`));
    const { violations } = await new AxeBuilder({ page }).withTags(WCAG_TAGS).analyze();
    for (const v of violations) {
      const targets = v.nodes.map((n) => n.target.join(" ")).join(", ");
      found.push(`${locale} ${theme} ${path}: ${v.id} (${v.impact}) at ${targets}`);
    }
    // The theme changes no widths: check horizontal scrolling once per locale.
    if (theme === "light") found.push(...(await overflowAt(page, `${locale} ${path}`)));
  }
  await page.close();
  return found;
}

for (const locale of LOCALES) {
  for (const theme of THEMES) {
    test(`every page has no WCAG 2.1 A/AA violations in ${locale}, ${theme}${theme === "light" ? ", and fits 375 and 1440 px" : ""}`, async ({
      browser,
      page,
      extraHTTPHeaders,
    }) => {
      test.setTimeout(120_000);

      // Signed out: the public pages.
      const anonymous = await browser.newContext({ extraHTTPHeaders });
      const publicPaths = [
        "/",
        "/sign-in",
        "/sign-in/check-email",
        "/sign-in/verify?error=expired",
        "/privacy",
        "/no-such-page",
      ];
      const publicViolations = await violationsOn(anonymous, publicPaths, { locale, theme });
      await anonymous.close();

      // Signed in: a group with an expense, a payment and a suggested transfer.
      const email = uniqueEmail();
      await signIn(page, email);
      const groupId = await createGroup(page, "A11y trip");
      const member = await joinedMember(
        browser,
        extraHTTPHeaders,
        await inviteLink(page),
        "A11y trip",
      );
      await page.reload();
      await addExpense(page, { description: "Dinner", amount: "60.00" });
      await addPayment(page, { to: member.email, amount: "5.00" });

      const group = `/groups/${groupId}`;
      const paths = [
        "/",
        "/groups/new",
        group,
        `${group}/activity`,
        `${group}/expenses?q=Dinner`,
        `${group}/expenses/new`,
        `${group}/payments/new`,
        await hrefOf(page, /^Edit payment/),
        await hrefOf(page, /^Delete payment/),
        await hrefOf(page, /^Mark as paid/),
        `${group}/leave`,
        await hrefOf(page, `Remove ${member.email}`),
        "/account",
        "/account/delete",
      ];
      await page.goto(`${group}/expenses?q=Dinner`);
      paths.push(await hrefOf(page, "Edit Dinner"), await hrefOf(page, "Delete Dinner"));

      // An invite to a group the signed-in user is not in.
      await createGroup(member.page, "Other trip");
      paths.push(await inviteLink(member.page));
      await member.context.close();

      const signedInViolations = await violationsOn(page.context(), paths, { locale, theme });
      expect([...publicViolations, ...signedInViolations]).toEqual([]);
    });
  }
}
