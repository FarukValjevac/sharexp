"use server";

import { notFound, redirect } from "next/navigation";
import { z } from "zod";
import { signInPath } from "@/lib/auth/safe-next";
import { requireUser } from "@/lib/auth/session";
import { isCurrencyCode } from "@/lib/currencies";
import { myBalance } from "@/lib/expenses/balance-queries";
import { joinByInvite, replaceInvite } from "./invite-queries";
import { canRevokeInvite, invitePath, isInviteTokenShaped } from "./invites";
import { canLeaveGroup, canRemoveMember } from "./leave";
import { requireMembership, withGroupLock } from "./membership";
import { type NewGroupErrors, parseNewGroup } from "./new-group";
import { deleteMembership, insertGroup } from "./queries";

const userIdSchema = z.uuid();

/** Errors per field, and the typed values to put back into the fields. */
export type NewGroupFormState = {
  errors: NewGroupErrors;
  name: string;
  currency: string | undefined;
} | null;

/** "New group" form: the signed-in user creates a group and becomes its creator and first member. */
export async function createGroup(
  _prev: NewGroupFormState,
  form: FormData,
): Promise<NewGroupFormState> {
  const user = await requireUser("/groups/new");
  const name = form.get("name");
  const currency = form.get("currency");
  const result = parseNewGroup({ name, currency });
  if (!result.ok) {
    return {
      errors: result.errors,
      name: typeof name === "string" ? name.slice(0, 200) : "",
      currency: isCurrencyCode(currency) ? currency : undefined,
    };
  }
  const id = await insertGroup(user.id, result.data);
  // No id: the account was deleted meanwhile, so the user is signed out.
  redirect(id ? `/groups/${id}` : signInPath("/groups/new"));
}

/** "Revoke link" on the group page (creator only): the old link stops working and a new one replaces it. */
export async function revokeInviteLink(form: FormData): Promise<void> {
  const access = await requireMembership(form.get("groupId"));
  await withGroupLock(access, async (tx, current) => {
    if (!canRevokeInvite(current.role)) {
      throw new Error("Only the group creator can revoke the link");
    }
    await replaceInvite(tx, current);
  });
  redirect(`/groups/${access.group.id}`);
}

/**
 * "Leave group" on the leave confirm page: ends the signed-in user's membership and goes home.
 * `canLeaveGroup` decides whether they may (never the creator, never with a balance other than
 * zero), with the balance read under the group's lock. Refused, the confirm page says why.
 */
export async function leaveGroup(form: FormData): Promise<void> {
  const access = await requireMembership(form.get("groupId"));
  const left = await withGroupLock(access, async (tx, current) => {
    const decision = canLeaveGroup(current, await myBalance(current, tx));
    return decision.allowed && deleteMembership(tx, current, current.user.id);
  });
  redirect(left ? "/" : `/groups/${access.group.id}/leave`);
}

/**
 * "Remove" on the remove confirm page (creator only, never themselves): ends the member's access
 * to the group at once and replaces the invite link they know. An id that is not a member of the
 * group answers 404 and changes nothing.
 */
export async function removeMember(form: FormData): Promise<void> {
  const access = await requireMembership(form.get("groupId"));
  const userId = userIdSchema.safeParse(form.get("userId"));
  if (!userId.success) notFound();
  const target = userId.data.toLowerCase();
  await withGroupLock(access, async (tx, current) => {
    if (!canRemoveMember(current, target)) throw new Error("You cannot remove this member");
    // The invite first, as `joinByInvite` locks it before the membership: the other way round, both
    // could wait for each other. `notFound` throws, which rolls the new link back.
    await replaceInvite(tx, current);
    if (!(await deleteMembership(tx, current, target))) notFound();
  });
  redirect(`/groups/${access.group.id}`);
}

/**
 * "Join" on the invite page: adds the signed-in user to the group of an active link and opens the
 * group. Safe to send twice; a member stays a member. An unknown, revoked or expired link goes back
 * to the invite page, which says it is not valid.
 */
export async function acceptInvite(form: FormData): Promise<void> {
  const token = form.get("token");
  if (!isInviteTokenShaped(token)) notFound();
  const user = await requireUser(invitePath(token));
  const groupId = await joinByInvite(token, user.id);
  redirect(groupId ? `/groups/${groupId}` : invitePath(token));
}
