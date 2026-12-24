import { describe, expect, it } from "vitest";
import { clientIpKey, requireProxySetting, trustsProxy, UNTRUSTED_IP_KEY } from "./client-ip";

const headers = (xff?: string) => new Headers(xff === undefined ? {} : { "x-forwarded-for": xff });
const trusted = { TRUST_PROXY: "1" };

describe("trustsProxy", () => {
  it.each(["1", "true", " TRUE "])("trusts %j", (value) => {
    expect(trustsProxy({ TRUST_PROXY: value })).toBe(true);
  });

  it.each([undefined, "", "0", "false", "yes"])("does not trust %j", (value) => {
    expect(trustsProxy({ TRUST_PROXY: value })).toBe(false);
  });
});

describe("requireProxySetting", () => {
  it.each([undefined, "", "  ", "yes", "on", "2", '"1"'])(
    "refuses production with TRUST_PROXY %j",
    (value) => {
      const check = () => requireProxySetting({ NODE_ENV: "production", TRUST_PROXY: value });
      expect(check).toThrow(/TRUST_PROXY.*1 \(or true\).*X-Forwarded-For.*0 \(or false\)/);
    },
  );

  it.each(["1", "true", "0", "false", " TRUE ", "False"])(
    "accepts production with TRUST_PROXY %j",
    (value) => {
      expect(() =>
        requireProxySetting({ NODE_ENV: "production", TRUST_PROXY: value }),
      ).not.toThrow();
    },
  );

  it.each([
    undefined,
    "",
    "http://localhost:3000",
    "https://LOCALHOST/app",
    "http://127.0.0.1:3000",
    "http://[::1]:3000",
  ])("accepts production without a proxy when APP_URL is %j", (url) => {
    const env = { NODE_ENV: "production", TRUST_PROXY: "0", APP_URL: url };
    expect(() => requireProxySetting(env)).not.toThrow();
  });

  it.each([
    ["0", "https://sharexp.example.com"],
    ["false", "https://sharexp.example.com"],
    ["0", "https://localhost.example.com"],
    ["0", "https://localhost@example.com"],
    ["0", "http://192.168.1.10:3000"],
  ])("refuses production with TRUST_PROXY %j when APP_URL is %j", (value, url) => {
    const check = () =>
      requireProxySetting({ NODE_ENV: "production", TRUST_PROXY: value, APP_URL: url });
    expect(check).toThrow(/TRUST_PROXY=0.*APP_URL.*TRUST_PROXY=1/);
  });

  it.each(["not a url", "ftp://localhost"])(
    "refuses production without a proxy when APP_URL is invalid: %j",
    (url) => {
      const env = { NODE_ENV: "production", TRUST_PROXY: "0", APP_URL: url };
      expect(() => requireProxySetting(env)).toThrow(
        /^APP_URL (is not a valid URL|must start with)/,
      );
    },
  );

  it("accepts production behind a proxy with a public APP_URL", () => {
    const env = {
      NODE_ENV: "production",
      TRUST_PROXY: "1",
      APP_URL: "https://sharexp.example.com",
    };
    expect(() => requireProxySetting(env)).not.toThrow();
  });

  it("checks nothing in development", () => {
    expect(() => requireProxySetting({ NODE_ENV: "development" })).not.toThrow();
    const env = {
      NODE_ENV: "development",
      TRUST_PROXY: "0",
      APP_URL: "https://sharexp.example.com",
    };
    expect(() => requireProxySetting(env)).not.toThrow();
  });
});

describe("clientIpKey", () => {
  it("ignores X-Forwarded-For without a trusted proxy, so a client cannot pick its own bucket", () => {
    expect(clientIpKey(headers("203.0.113.7"), {})).toBeNull();
    expect(clientIpKey(headers("203.0.113.7"), { TRUST_PROXY: "0" })).toBeNull();
  });

  it("takes the rightmost address, the one the trusted proxy appended", () => {
    expect(clientIpKey(headers("198.51.100.1, 203.0.113.7"), trusted)).toBe("203.0.113.7");
    expect(clientIpKey(headers("2001:db8::1"), trusted)).toBe("2001:db8::1");
  });

  it("falls back to the shared key when the header is missing or not an address", () => {
    expect(clientIpKey(headers(), trusted)).toBe(UNTRUSTED_IP_KEY);
    expect(clientIpKey(headers("203.0.113.7, evil"), trusted)).toBe(UNTRUSTED_IP_KEY);
    expect(clientIpKey(headers(""), trusted)).toBe(UNTRUSTED_IP_KEY);
  });
});
