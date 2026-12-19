import "server-only";
import nodemailer, { type Transporter } from "nodemailer";
import { mailConfig, smtpTransportOptions, type MailConfig } from "./mail-config";

export type Mail = {
  to: string;
  subject: string;
  text: string;
  html?: string;
};

// Read the env and open the transport once per process; dev hot reload would otherwise build a new one each time.
const globalForMail = globalThis as unknown as {
  sharexpMail?: { config: MailConfig; transport: Transporter };
};

function mailer() {
  if (!globalForMail.sharexpMail) {
    const config = mailConfig();
    globalForMail.sharexpMail = {
      config,
      transport: nodemailer.createTransport(smtpTransportOptions(config)),
    };
  }
  return globalForMail.sharexpMail;
}

/** Sends one mail from MAIL_FROM over SMTP_URL; rejects when the SMTP server refuses or is unreachable. */
export async function sendMail(mail: Mail): Promise<void> {
  const { config, transport } = mailer();
  await transport.sendMail({ from: config.from, ...mail });
}
