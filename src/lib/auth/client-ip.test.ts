import { describe, expect, it } from "vitest";
import { clientIpKey, trustsProxy, UNTRUSTED_IP_KEY } from "./client-ip";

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

describe("clientIpKey", () => {
  it("ignores X-Forwarded-For without a trusted proxy, so a client cannot pick its own bucket", () => {
    expect(clientIpKey(headers("203.0.113.7"), {})).toBe(UNTRUSTED_IP_KEY);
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
