import { describe, expect, it, vi } from "vitest";
import { mailConfig, smtpTransportOptions } from "./mail-config";

const transport = vi.hoisted(() => ({ sendMail: vi.fn(async () => ({})) }));
const createTransport = vi.hoisted(() => vi.fn(() => transport));

vi.mock("server-only", () => ({}));
vi.mock("nodemailer", () => ({ default: { createTransport } }));

describe("sendMail", () => {
  it("opens the transport once with the timeouts and sends from MAIL_FROM", async () => {
    const { sendMail } = await import("./mail");

    await sendMail({ to: "a@example.test", subject: "Hi", text: "One" });
    await sendMail({ to: "b@example.test", subject: "Hi", text: "Two" });

    expect(createTransport).toHaveBeenCalledTimes(1);
    expect(createTransport).toHaveBeenCalledWith(smtpTransportOptions(mailConfig()));
    expect(transport.sendMail).toHaveBeenLastCalledWith({
      from: mailConfig().from,
      to: "b@example.test",
      subject: "Hi",
      text: "Two",
    });
  });
});
