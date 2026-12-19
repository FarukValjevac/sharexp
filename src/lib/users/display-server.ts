import "server-only";

import { getTranslations } from "next-intl/server";
import { displayUser, type UserEmail } from "./display";

/** `displayUser` with the "Deleted member" label in the request's language. */
export async function getUserLabel(): Promise<(email: UserEmail) => string> {
  const deletedLabel = (await getTranslations("Users"))("deletedMember");
  return (email) => displayUser(email, deletedLabel);
}
