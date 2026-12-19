import { randomUUID } from "node:crypto";
import { expect, test } from "@playwright/test";
import nodemailer from "nodemailer";
import { mailConfig } from "../src/lib/mail-config";
import { deleteMessagesFor, latestLinkFor } from "./mail";

// Sends straight to the mail catcher with the app's SMTP settings and reads it back through its API.
async function send(to: string, text: string) {
  const { smtpUrl, from } = mailConfig();
  await nodemailer.createTransport(smtpUrl).sendMail({ from, to, subject: "Test", text });
}

test("mail catcher returns the newest link for an address and deletes its mail", async () => {
  const email = `${randomUUID()}@example.test`;
  const other = `${randomUUID()}@example.test`;

  await send(email, "Open https://example.test/first to continue.");
  expect(await latestLinkFor(email)).toBe("https://example.test/first");

  await send(other, "Not for you: https://example.test/other");
  await send(email, "Open https://example.test/second?token=abc.\nThanks");
  await expect.poll(() => latestLinkFor(email)).toBe("https://example.test/second?token=abc");

  await deleteMessagesFor(email);
  await expect(latestLinkFor(email, 1_000)).rejects.toThrow(/no mail with a link arrived/);
  expect(await latestLinkFor(other)).toBe("https://example.test/other");
  await deleteMessagesFor(other);
});
