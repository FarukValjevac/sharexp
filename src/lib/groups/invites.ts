import { generateToken, isTokenShaped } from "@/lib/auth/tokens";

/** A new invite token: 32 random bytes, base64url (43 characters, URL-safe). */
export const generateInviteToken = generateToken;

/** True when the value looks like an invite token; anything else is never looked up. */
export const isInviteTokenShaped = isTokenShaped;

/** The path of an invite link. Only call it with a token-shaped value. */
export function invitePath(token: string): string {
  return `/invite/${token}`;
}

/** What the database knows about an invite token, for the signed-in user (if any). */
export type InviteLookup =
  | { groupId: string; groupName: string; revokedAt: Date | null; isMember: boolean }
  // No invite with this token.
  | undefined;

export type InviteDecision =
  | { kind: "invalid" }
  | { kind: "signIn" }
  | { kind: "member"; groupId: string }
  | { kind: "join"; groupId: string; groupName: string };

/**
 * What `/invite/<token>` does: an unknown or revoked link is not valid (for everyone, signed in or
 * not); a signed-out visitor signs in first; a member goes straight to the group; anyone else may join.
 */
export function decideInvite(lookup: InviteLookup, signedIn: boolean): InviteDecision {
  if (!lookup || lookup.revokedAt) return { kind: "invalid" };
  if (!signedIn) return { kind: "signIn" };
  if (lookup.isMember) return { kind: "member", groupId: lookup.groupId };
  return { kind: "join", groupId: lookup.groupId, groupName: lookup.groupName };
}

/** Only the creator may revoke the link; any member may see and share it. */
export function canRevokeInvite(role: "creator" | "member"): boolean {
  return role === "creator";
}
