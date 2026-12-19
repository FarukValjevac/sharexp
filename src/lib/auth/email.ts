import { z } from "zod";

/** A sign-in email: trimmed, lowercased, a valid address of at most 254 characters. */
export const emailSchema = z.string().trim().toLowerCase().max(254).pipe(z.email());

/** The normalised email, or null when the value is not a valid address. */
export function parseEmail(value: unknown): string | null {
  const result = emailSchema.safeParse(value);
  return result.success ? result.data : null;
}
