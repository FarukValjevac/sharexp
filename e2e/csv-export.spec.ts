import { randomUUID } from "node:crypto";
import { readFile } from "node:fs/promises";
import { expect, signIn, test, uniqueEmail } from "./auth";
import { addExpense, createGroup, inviteLink, joinedMember } from "./groups";

test("a member downloads the group's expenses and payments as CSV", async ({
  page,
  browser,
  extraHTTPHeaders,
}) => {
  const email = uniqueEmail();
  await signIn(page, email);
  const name = `Köln trip ${randomUUID().slice(0, 8)}`;
  const id = await createGroup(page, name, "EUR");
  const member = await joinedMember(browser, extraHTTPHeaders, await inviteLink(page), name);
  await page.reload();

  // A description a spreadsheet would run as a formula, with a comma and quotes in it.
  await addExpense(page, { description: '=1+1, "quoted"', amount: "1234.50" });

  // The member pays back part of it with a note.
  await member.page.goto(`/groups/${id}/payments/new`);
  await member.page.getByLabel("To", { exact: true }).selectOption({ label: email });
  await member.page.getByLabel("Amount (EUR)").fill("17.25");
  await member.page.getByLabel("Date").fill("2026-12-05");
  await member.page.getByLabel("Note (optional)").fill("@cash");
  await member.page.getByRole("button", { name: "Record payment" }).click();
  await expect(member.page).toHaveURL(`/groups/${id}`);

  await page.reload();
  const downloading = page.waitForEvent("download");
  await page.getByRole("link", { name: "Export as CSV" }).click();
  const download = await downloading;
  expect(download.suggestedFilename()).toBe(`${name}.csv`);
  const text = await readFile(await download.path(), "utf8");

  expect(text.startsWith("\uFEFF")).toBe(true);
  const lines = text.slice(1).split("\r\n");
  // Every line ends with CRLF, so the last split part is empty.
  expect(lines.at(-1)).toBe("");
  expect(lines[0]).toBe(
    "type,date,description,paid by,paid to,participants,original amount,original currency,amount,home currency,rate date",
  );
  expect(lines).toHaveLength(4);
  const expenseLine = lines.find((line) => line.startsWith("expense,"));
  // The form's default date is today on the server; its rate date is the same day.
  const today = /^expense,(\d{4}-\d{2}-\d{2}),/.exec(expenseLine ?? "")?.[1];
  expect(today).toBeDefined();
  expect(expenseLine).toBe(
    `expense,${today},"'=1+1, ""quoted""",${email},,${email}; ${member.email},1234.50,EUR,1234.50,EUR,${today}`,
  );
  const paymentLine = lines.find((line) => line.startsWith("payment,"));
  expect(paymentLine).toBe(
    `payment,2026-12-05,'@cash,${member.email},${email},,17.25,EUR,17.25,EUR,`,
  );

  // The response itself: CSV in UTF-8, as an attachment, never cached.
  const response = await page.request.get(`/groups/${id}/export.csv`);
  expect(response.status()).toBe(200);
  expect(response.headers()["content-type"]).toBe("text/csv; charset=utf-8");
  expect(response.headers()["content-disposition"]).toMatch(/^attachment; filename="koln-trip-/);
  expect(response.headers()["cache-control"]).toContain("no-store");
  await member.context.close();
});

test("non-members and signed-out visitors get 404 from the CSV export", async ({
  page,
  browser,
  extraHTTPHeaders,
}) => {
  await signIn(page, uniqueEmail());
  const name = `Private ${randomUUID().slice(0, 8)}`;
  const id = await createGroup(page, name, "EUR");
  await addExpense(page, { description: "Secret dinner", amount: "10.00" });
  const path = `/groups/${id}/export.csv`;

  const outsiderContext = await browser.newContext({ extraHTTPHeaders });
  const outsider = await outsiderContext.newPage();
  await signIn(outsider, uniqueEmail());
  const asOutsider = await outsider.request.get(path, { maxRedirects: 0 });
  expect(asOutsider.status()).toBe(404);
  expect(await asOutsider.text()).not.toContain("Secret dinner");
  await outsiderContext.close();

  const signedOutContext = await browser.newContext({ extraHTTPHeaders });
  const signedOut = await signedOutContext.request.get(path, { maxRedirects: 0 });
  expect(signedOut.status()).toBe(404);
  expect(await signedOut.text()).not.toContain("Secret dinner");
  await signedOutContext.close();

  // A malformed id and an unknown group answer the same.
  expect((await page.request.get("/groups/not-a-group/export.csv")).status()).toBe(404);
  expect((await page.request.get(`/groups/${randomUUID()}/export.csv`)).status()).toBe(404);

  // The member gets the file, so the requests above did reach the route.
  const asMember = await page.request.get(path);
  expect(asMember.status()).toBe(200);
  expect(await asMember.text()).toContain("Secret dinner");
});
