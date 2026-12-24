import { expiresAt, generateToken, hashToken, isActive, isTokenShaped } from "@/lib/auth/tokens";
import { encryptText, inviteKey } from "@/lib/encryption";

/** An invite link works for 7 days. */
export const INVITE_TTL_MS = 7 * 24 * 60 * 60 * 1000;

/** A new invite token: 32 random bytes, base64url (43 characters, URL-safe). */
export const generateInviteToken = generateToken;

/** The columns of a new invite: its token as a hash and encrypted, never in clear text. */
export function newInvite(token = generateInviteToken(), key = inviteKey()) {
  return {
    tokenHash: hashToken(token),
    tokenEncrypted: encryptText(token, key),
    expiresAt: expiresAt(new Date(), INVITE_TTL_MS),
  };
}

/** True when the value looks like an invite token; anything else is never looked up. */
export const isInviteTokenShaped = isTokenShaped;

/** The path of an invite link. Only call it with a token-shaped value. */
export function invitePath(token: string): string {
  return `/invite/${token}`;
}

/** What the database knows about an invite token, for the signed-in user (if any). */
export type InviteLookup =
  | {
      groupId: string;
      groupName: string;
      expiresAt: Date;
      revokedAt: Date | null;
      isMember: boolean;
    }
  // No invite with this token.
  | undefined;

export type InviteDecision =
  | { kind: "invalid" }
  | { kind: "signIn" }
  | { kind: "member"; groupId: string }
  | { kind: "join"; groupId: string; groupName: string };

/**
 * What `/invite/<token>` does: an unknown, revoked or expired link is not valid (for everyone, signed
 * in or not); a signed-out visitor signs in first; a member goes straight to the group; anyone else may join.
 */
export function decideInvite(lookup: InviteLookup, signedIn: boolean, now: Date): InviteDecision {
  if (!lookup || lookup.revokedAt || !isActive(lookup.expiresAt, now)) return { kind: "invalid" };
  if (!signedIn) return { kind: "signIn" };
  if (lookup.isMember) return { kind: "member", groupId: lookup.groupId };
  return { kind: "join", groupId: lookup.groupId, groupName: lookup.groupName };
}

/** Only the creator may revoke the link; any member may see and share it. */
export function canRevokeInvite(role: "creator" | "member"): boolean {
  return role === "creator";
}
