import { z } from "zod";
import { isCurrencyCode } from "@/lib/currencies";

export const GROUP_NAME_MAX = 80;

// C0 control characters (including NUL, tab and newline) and DEL. Postgres text cannot hold NUL.
export const CONTROL_CHARACTER = /[\u0000-\u001f\u007f]/;

/**
 * A group name: trimmed, 1 to 80 characters (code points, as the database counts them), without
 * control characters.
 */
export const groupNameSchema = z
  .string()
  .trim()
  .min(1, "required")
  .refine((name) => [...name].length <= GROUP_NAME_MAX, "tooLong")
  .refine((name) => !CONTROL_CHARACTER.test(name), "controlCharacters");

export const newGroupSchema = z.object({
  name: groupNameSchema,
  currency: z.string().refine(isCurrencyCode, "invalid"),
});

export type NewGroup = z.infer<typeof newGroupSchema>;

type NameError = "required" | "tooLong" | "controlCharacters";

export type NewGroupErrors = {
  name?: NameError;
  currency?: "invalid";
};

export type NewGroupResult = { ok: true; data: NewGroup } | { ok: false; errors: NewGroupErrors };

const NAME_ERRORS: readonly string[] = ["tooLong", "controlCharacters"] satisfies NameError[];
const isNameError = (message: string): message is NameError => NAME_ERRORS.includes(message);

/** Checks the "new group" form. Error codes map to translated messages next to each field. */
export function parseNewGroup(input: { name: unknown; currency: unknown }): NewGroupResult {
  const result = newGroupSchema.safeParse(input);
  if (result.success) return { ok: true, data: result.data };
  const errors: NewGroupErrors = {};
  for (const issue of result.error.issues) {
    const field = issue.path[0];
    if (field === "name" && !errors.name) {
      errors.name = isNameError(issue.message) ? issue.message : "required";
    }
    if (field === "currency") errors.currency = "invalid";
  }
  return { ok: false, errors };
}
