// How an invite token is stored. No `server-only` here: the seed script and the e2e tests use it too.
import { createCipheriv, createDecipheriv, randomBytes } from "node:crypto";
import { expiresAt, hashToken } from "@/lib/auth/tokens";
import { generateInviteToken, INVITE_TTL_MS } from "./invites";

type Env = Record<string, string | undefined>;

/** Public, so no secret: used outside production when `INVITE_KEY` is not set, and by the e2e server. */
export const DEVELOPMENT_INVITE_KEY = Buffer.from("sharexp-local-development-key-32");

const CIPHER = "aes-256-gcm";
const IV_BYTES = 12;
const TAG_BYTES = 16;

/**
 * The key from `INVITE_KEY`: 32 bytes in base64. Throws when it is malformed, or missing in production;
 * the message never contains the value.
 */
export function inviteKey(env: Env = process.env): Buffer {
  const value = env.INVITE_KEY?.trim();
  if (!value && env.NODE_ENV !== "production") return DEVELOPMENT_INVITE_KEY;
  const key = Buffer.from(value ?? "", "base64");
  // Node.js skips characters that are not base64, so compare with what it read.
  if (key.length === 32 && key.toString("base64") === value) return key;
  throw new Error(
    "INVITE_KEY is missing or not 32 bytes in base64. It encrypts the invite links in the database. " +
      "Create one with `openssl rand -base64 32` and keep it: with another key, every group gets a new link.",
  );
}

/** AES-256-GCM with a random IV: base64 of IV, authentication tag and ciphertext. */
export function encryptInviteToken(token: string, key: Buffer): string {
  const iv = randomBytes(IV_BYTES);
  const cipher = createCipheriv(CIPHER, key, iv, { authTagLength: TAG_BYTES });
  const encrypted = Buffer.concat([cipher.update(token, "utf8"), cipher.final()]);
  return Buffer.concat([iv, cipher.getAuthTag(), encrypted]).toString("base64");
}

/** The token, or null when the value was changed or encrypted with another key. */
export function decryptInviteToken(value: string, key: Buffer): string | null {
  const bytes = Buffer.from(value, "base64");
  try {
    const iv = bytes.subarray(0, IV_BYTES);
    const decipher = createDecipheriv(CIPHER, key, iv, { authTagLength: TAG_BYTES });
    decipher.setAuthTag(bytes.subarray(IV_BYTES, IV_BYTES + TAG_BYTES));
    const token = decipher.update(bytes.subarray(IV_BYTES + TAG_BYTES));
    return Buffer.concat([token, decipher.final()]).toString("utf8");
  } catch {
    return null;
  }
}

/** The columns of a new invite: its token as a hash and encrypted, never in clear text. */
export function newInvite(token = generateInviteToken(), key = inviteKey()) {
  return {
    tokenHash: hashToken(token),
    tokenEncrypted: encryptInviteToken(token, key),
    expiresAt: expiresAt(new Date(), INVITE_TTL_MS),
  };
}
