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

  it("does not ask for it in development", () => {
    expect(() => requireProxySetting({ NODE_ENV: "development" })).not.toThrow();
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
