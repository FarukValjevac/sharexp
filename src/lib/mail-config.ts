/** Local mail catcher (Mailpit in docker-compose.yml); override with SMTP_URL. */
export const DEFAULT_SMTP_URL = "smtp://localhost:1025";
export const DEFAULT_MAIL_FROM = "sharexp <no-reply@sharexp.localhost>";
export const DEFAULT_APP_URL = "http://localhost:3000";

export type MailConfig = {
  /** SMTP server, e.g. `smtp://localhost:1025` or `smtps://user:pass@smtp.example.com:465`. */
  smtpUrl: string;
  /** Sender address, e.g. `sharexp <no-reply@example.com>`. */
  from: string;
};

/**
 * Upper bounds in milliseconds for one SMTP exchange, so a slow or hanging server cannot hold a request open for
 * minutes (nodemailer's defaults: connection 2 min, greeting 30 s, socket 10 min).
 */
export const SMTP_TIMEOUTS = {
  connectionTimeout: 10_000,
  greetingTimeout: 10_000,
  socketTimeout: 20_000,
} as const;

export type SmtpTransportOptions = typeof SMTP_TIMEOUTS & { url: string };

type Env = Record<string, string | undefined>;

/** Reads the mail settings from the environment; empty values count as unset. */
export function mailConfig(env: Env = process.env): MailConfig {
  const smtpUrl = env.SMTP_URL?.trim() || DEFAULT_SMTP_URL;
  let protocol: string;
  try {
    protocol = new URL(smtpUrl).protocol;
  } catch {
    throw new Error("SMTP_URL is not a valid URL");
  }
  if (protocol !== "smtp:" && protocol !== "smtps:") {
    throw new Error("SMTP_URL must start with smtp:// or smtps://");
  }
  return { smtpUrl, from: env.MAIL_FROM?.trim() || DEFAULT_MAIL_FROM };
}

/** Options for `nodemailer.createTransport`: the SMTP URL with explicit timeouts. */
export function smtpTransportOptions(config: MailConfig): SmtpTransportOptions {
  return { url: config.smtpUrl, ...SMTP_TIMEOUTS };
}

/**
 * Public base URL of the app, used to build links in mails (no trailing slash).
 * Only http and https are accepted.
 */
export function appUrl(env: Env = process.env): string {
  const raw = env.APP_URL?.trim() || DEFAULT_APP_URL;
  let url: URL;
  try {
    url = new URL(raw);
  } catch {
    throw new Error("APP_URL is not a valid URL");
  }
  if (url.protocol !== "http:" && url.protocol !== "https:") {
    throw new Error("APP_URL must start with http:// or https://");
  }
  return url.origin + url.pathname.replace(/\/+$/, "");
}

/** SMTP hosts that mean "this machine": only then is the mail catcher worth pointing at. */
const LOOPBACK_HOSTS = new Set(["localhost", "127.0.0.1", "[::1]"]);
export const DEFAULT_MAIL_UI_PORT = 8025;

/**
 * Web address of the local mail catcher, or null when mail goes to another host or the settings are invalid.
 * Decided by the SMTP host, not by NODE_ENV: the production build in the e2e run also sends to the catcher.
 * The address is `MAIL_UI_URL` if set (http or https only), otherwise `http://localhost:<MAIL_UI_PORT or 8025>`.
 */
export function localMailCatcherUrl(env: Env = process.env): string | null {
  let smtpHost: string;
  try {
    smtpHost = new URL(mailConfig(env).smtpUrl).hostname.toLowerCase();
  } catch {
    return null;
  }
  if (!LOOPBACK_HOSTS.has(smtpHost)) return null;

  const uiUrl = env.MAIL_UI_URL?.trim();
  if (uiUrl) {
    try {
      const url = new URL(uiUrl);
      return url.protocol === "http:" || url.protocol === "https:" ? url.href : null;
    } catch {
      return null;
    }
  }
  const port = Number(env.MAIL_UI_PORT?.trim().match(/^\d{1,5}$/)?.[0]);
  const validPort = Number.isInteger(port) && port >= 1 && port <= 65535;
  return `http://localhost:${validPort ? port : DEFAULT_MAIL_UI_PORT}`;
}
