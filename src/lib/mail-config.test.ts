import { describe, expect, it } from "vitest";
import {
  DEFAULT_APP_URL,
  DEFAULT_MAIL_FROM,
  DEFAULT_SMTP_URL,
  SMTP_TIMEOUTS,
  appUrl,
  mailConfig,
  smtpTransportOptions,
} from "./mail-config";

describe("mailConfig", () => {
  it("falls back to the local mail catcher on port 1025", () => {
    expect(mailConfig({})).toEqual({ smtpUrl: DEFAULT_SMTP_URL, from: DEFAULT_MAIL_FROM });
    expect(DEFAULT_SMTP_URL).toBe("smtp://localhost:1025");
  });

  it("uses SMTP_URL and MAIL_FROM when they are set", () => {
    expect(
      mailConfig({
        SMTP_URL: "smtps://user:secret@smtp.example.com:465",
        MAIL_FROM: "Team <team@example.com>",
      }),
    ).toEqual({
      smtpUrl: "smtps://user:secret@smtp.example.com:465",
      from: "Team <team@example.com>",
    });
  });

  it("treats empty or blank values as unset", () => {
    expect(mailConfig({ SMTP_URL: "", MAIL_FROM: "  " })).toEqual({
      smtpUrl: DEFAULT_SMTP_URL,
      from: DEFAULT_MAIL_FROM,
    });
  });

  it("rejects a URL that is not SMTP", () => {
    expect(() => mailConfig({ SMTP_URL: "http://localhost:1025" })).toThrow(
      "SMTP_URL must start with smtp:// or smtps://",
    );
  });

  it("rejects a malformed URL without echoing it", () => {
    expect(() => mailConfig({ SMTP_URL: "not a url secret" })).toThrow(
      /^SMTP_URL is not a valid URL$/,
    );
  });
});

describe("smtpTransportOptions", () => {
  it("passes the SMTP URL with connection, greeting and socket timeouts of at most 20 seconds", () => {
    const options = smtpTransportOptions(mailConfig({ SMTP_URL: "smtp://mail.example.com:587" }));
    expect(options).toEqual({
      url: "smtp://mail.example.com:587",
      connectionTimeout: 10_000,
      greetingTimeout: 10_000,
      socketTimeout: 20_000,
    });
    for (const ms of Object.values(SMTP_TIMEOUTS)) {
      expect(ms).toBeGreaterThan(0);
      expect(ms).toBeLessThanOrEqual(20_000);
    }
  });
});

describe("appUrl", () => {
  it("falls back to the dev server", () => {
    expect(appUrl({})).toBe(DEFAULT_APP_URL);
    expect(DEFAULT_APP_URL).toBe("http://localhost:3000");
  });

  it("uses APP_URL without a trailing slash", () => {
    expect(appUrl({ APP_URL: "https://sharexp.example.com/" })).toBe("https://sharexp.example.com");
    expect(appUrl({ APP_URL: "https://example.com/app//" })).toBe("https://example.com/app");
  });

  it("treats an empty APP_URL as unset", () => {
    expect(appUrl({ APP_URL: "" })).toBe(DEFAULT_APP_URL);
  });

  it("rejects other protocols and malformed values", () => {
    expect(() => appUrl({ APP_URL: "javascript:alert(1)" })).toThrow(
      "APP_URL must start with http:// or https://",
    );
    expect(() => appUrl({ APP_URL: "localhost:3000/x y" })).toThrow();
  });
});
