"use server";

import { redirect } from "next/navigation";
import { deleteCurrentSession, requireUser } from "@/lib/auth/session";
import { deleteAccount } from "./delete-queries";

/**
 * The confirm button on /account/delete: deletes the signed-in user's account, signs them out and
 * goes home. While a balance in a current group is not zero nothing changes and the confirm page
 * shows why.
 */
export async function deleteMyAccount(): Promise<void> {
  const user = await requireUser("/account/delete");
  const decision = await deleteAccount(user.id);
  if (!decision.allowed) redirect("/account/delete");
  // The session row is gone already; this clears the cookie.
  await deleteCurrentSession();
  redirect("/");
}
