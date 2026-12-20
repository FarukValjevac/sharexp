import type { Page } from "@playwright/test";
import { expect, signIn, test, uniqueEmail } from "./auth";
import { createGroup } from "./groups";

const groupNav = (page: Page) => page.getByRole("navigation", { name: "Group" });
const current = (page: Page) => groupNav(page).locator('[aria-current="page"]');

test("the group navigation marks the section that is open", async ({ page }) => {
  await signIn(page, uniqueEmail());
  const id = await createGroup(page, "Ski weekend");

  const nav = groupNav(page);
  await expect(nav.getByRole("link")).toHaveText(["Overview", "Expenses", "Activity", "Settle up"]);
  await expect(current(page)).toHaveText("Overview");

  await nav.getByRole("link", { name: "Expenses" }).click();
  await expect(page).toHaveURL(`/groups/${id}/expenses`);
  await expect(current(page)).toHaveText("Expenses");

  await nav.getByRole("link", { name: "Activity" }).click();
  await expect(page).toHaveURL(`/groups/${id}/activity`);
  await expect(current(page)).toHaveText("Activity");

  // Settle up is a section of the group page.
  await nav.getByRole("link", { name: "Settle up" }).click();
  await expect(page).toHaveURL(`/groups/${id}#settle-up`);
  await expect(page.getByRole("region", { name: "Settle up" })).toBeInViewport();

  // Outside a group there is no group navigation.
  await page.goto("/");
  await expect(groupNav(page)).toHaveCount(0);
});

test("on a phone the group navigation is a bar at the bottom that leaves the footer visible", async ({
  page,
}) => {
  await signIn(page, uniqueEmail());
  await page.setViewportSize({ width: 375, height: 740 });
  await createGroup(page, "Flat 3B");

  const nav = groupNav(page);
  await expect(nav).toHaveCSS("position", "fixed");
  const box = await nav.boundingBox();
  expect(box!.y + box!.height).toBeCloseTo(740, 0);

  // Scrolled to the end, the privacy link sits above the bar, not under it.
  await page.evaluate(() => window.scrollTo(0, document.documentElement.scrollHeight));
  const privacy = page.getByRole("contentinfo").getByRole("link", { name: "Privacy" });
  const link = await privacy.boundingBox();
  expect(link!.y + link!.height).toBeLessThanOrEqual(box!.y);
  await privacy.click();
  await expect(page).toHaveURL("/privacy");
});
