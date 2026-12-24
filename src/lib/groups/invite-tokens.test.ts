import { randomBytes } from "node:crypto";
import { describe, expect, it } from "vitest";
import { hashToken } from "@/lib/auth/tokens";
import {
  decryptInviteToken,
  DEVELOPMENT_INVITE_KEY,
  encryptInviteToken,
  inviteKey,
  newInvite,
} from "./invite-tokens";
import { generateInviteToken } from "./invites";

const key = randomBytes(32);
const token = generateInviteToken();

describe("encryptInviteToken and decryptInviteToken", () => {
  it("give the token back with the same key", () => {
    expect(decryptInviteToken(encryptInviteToken(token, key), key)).toBe(token);
  });

  it("encrypt the same token differently every time", () => {
    expect(encryptInviteToken(token, key)).not.toBe(encryptInviteToken(token, key));
  });

  it("do not read a value encrypted with another key", () => {
    expect(decryptInviteToken(encryptInviteToken(token, key), randomBytes(32))).toBeNull();
  });

  it.each([
    ["IV", 0],
    ["authentication tag", 12],
    ["ciphertext", 28],
  ])("do not read a value with a changed %s", (_part, index) => {
    const bytes = Buffer.from(encryptInviteToken(token, key), "base64");
    bytes[index]! ^= 1;
    expect(decryptInviteToken(bytes.toString("base64"), key)).toBeNull();
  });

  it("do not read an empty or shortened value", () => {
    const bytes = Buffer.from(encryptInviteToken(token, key), "base64");
    for (const length of [0, 5, 12, 20, 28, bytes.length - 1]) {
      const value = bytes.subarray(0, length).toString("base64");
      expect(decryptInviteToken(value, key)).toBeNull();
    }
  });
});

describe("newInvite", () => {
  it("holds the hash and the encrypted token, not the token", () => {
    const invite = newInvite(token, key);
    expect(invite.tokenHash).toBe(hashToken(token));
    expect(decryptInviteToken(invite.tokenEncrypted, key)).toBe(token);
    expect(JSON.stringify(invite)).not.toContain(token);
  });
});

describe("inviteKey", () => {
  it.each(["production", "development"])("reads 32 bytes in base64 in %s", (NODE_ENV) => {
    const INVITE_KEY = ` ${key.toString("base64")}\n`;
    expect(inviteKey({ NODE_ENV, INVITE_KEY })).toEqual(key);
  });

  it.each([undefined, "", "  "])("refuses production with INVITE_KEY %j", (INVITE_KEY) => {
    expect(() => inviteKey({ NODE_ENV: "production", INVITE_KEY })).toThrow(/INVITE_KEY/);
  });

  it.each([undefined, "", "  "])("uses the development key elsewhere for %j", (INVITE_KEY) => {
    expect(inviteKey({ NODE_ENV: "development", INVITE_KEY })).toBe(DEVELOPMENT_INVITE_KEY);
    expect(inviteKey({ INVITE_KEY })).toBe(DEVELOPMENT_INVITE_KEY);
  });

  it.each([
    ["31 bytes", randomBytes(31).toString("base64")],
    ["33 bytes", randomBytes(33).toString("base64")],
    ["hex", key.toString("hex")],
    ["other characters", `!${key.toString("base64")}`],
    ["no padding", key.toString("base64").replace("=", "")],
  ])("refuses a malformed key everywhere without showing it: %s", (_what, INVITE_KEY) => {
    for (const NODE_ENV of ["production", "development"]) {
      let message = "";
      try {
        inviteKey({ NODE_ENV, INVITE_KEY });
      } catch (error) {
        message = String(error);
      }
      expect(message).toContain("INVITE_KEY is missing or not 32 bytes in base64");
      expect(message).not.toContain(INVITE_KEY);
    }
  });
});
