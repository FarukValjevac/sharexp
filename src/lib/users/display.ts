/** A user's email as stored: null once the account was deleted. */
export type UserEmail = string | null;

/**
 * How the app shows a user, everywhere a user appears (members, expenses, payments, balances,
 * settle up, the activity feed, search filters, the CSV export): the email, or `deletedLabel`
 * ("Deleted member", translated) for a deleted account.
 */
export function displayUser(email: UserEmail, deletedLabel: string): string {
  return email ?? deletedLabel;
}
