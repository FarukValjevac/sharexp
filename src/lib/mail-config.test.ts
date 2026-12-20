import { describe, expect, it } from "vitest";
import {
  DEFAULT_APP_URL,
  DEFAULT_MAIL_FROM,
  DEFAULT_SMTP_URL,
  SMTP_TIMEOUTS,
  appUrl,
  localMailCatcherUrl,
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

describe("localMailCatcherUrl", () => {
  it("points at the catcher on port 8025 with the default SMTP_URL", () => {
    expect(localMailCatcherUrl({})).toBe("http://localhost:8025");
    expect(localMailCatcherUrl({ SMTP_URL: "" })).toBe("http://localhost:8025");
  });

  it.each([
    "smtp://localhost:1025",
    "smtp://LOCALHOST:2525",
    "smtp://127.0.0.1:1025",
    "smtp://[::1]:1025",
    "smtps://user:secret@localhost:465",
  ])("shows the hint for the loopback host in %s", (smtpUrl) => {
    expect(localMailCatcherUrl({ SMTP_URL: smtpUrl })).toBe("http://localhost:8025");
  });

  it.each([
    "smtps://user:secret@smtp.example.com:465",
    "smtp://mailpit:1025",
    "smtp://127.0.0.2:1025",
    "smtp://localhost.example.com:1025",
    "smtp://192.168.1.10:1025",
  ])("hides the hint for the other host in %s", (smtpUrl) => {
    expect(
      localMailCatcherUrl({ SMTP_URL: smtpUrl, MAIL_UI_URL: "http://localhost:8025" }),
    ).toBeNull();
  });

  it("hides the hint when SMTP_URL is invalid instead of throwing", () => {
    expect(localMailCatcherUrl({ SMTP_URL: "not a url" })).toBeNull();
    expect(localMailCatcherUrl({ SMTP_URL: "http://localhost:1025" })).toBeNull();
  });

  it("uses MAIL_UI_PORT for the default address", () => {
    expect(localMailCatcherUrl({ MAIL_UI_PORT: "18025" })).toBe("http://localhost:18025");
    expect(localMailCatcherUrl({ MAIL_UI_PORT: " " })).toBe("http://localhost:8025");
  });

  it.each(["0", "65536", "80a", "-1", "localhost:1"])(
    "falls back to 8025 for the invalid MAIL_UI_PORT %s",
    (port) => {
      expect(localMailCatcherUrl({ MAIL_UI_PORT: port })).toBe("http://localhost:8025");
    },
  );

  it("prefers MAIL_UI_URL over MAIL_UI_PORT", () => {
    expect(
      localMailCatcherUrl({ MAIL_UI_URL: "http://mail.localhost:9000/", MAIL_UI_PORT: "18025" }),
    ).toBe("http://mail.localhost:9000/");
  });

  it("hides the hint for a MAIL_UI_URL that is not http or https", () => {
    expect(localMailCatcherUrl({ MAIL_UI_URL: "javascript:alert(1)" })).toBeNull();
    expect(localMailCatcherUrl({ MAIL_UI_URL: "not a url" })).toBeNull();
  });
});
