// The expense form: reads and checks what was posted and turns it into an `ExpenseWrite`. Pure.
import { z } from "zod";
import { CONTROL_CHARACTER } from "@/lib/groups/new-group";
import {
  type AmountError,
  minorDigits,
  minorToDecimal,
  parseAmount,
  parsePercent,
} from "@/lib/money";
import type { ExpenseWrite } from "./records";
import { inJoinOrder, isSplitMode, type SplitMode, splitExpense } from "./split";

export const DESCRIPTION_MAX = 100;
export const FIRST_DATE = "2000-01-01";
export const LAST_DATE = "2099-12-31";
// Longest text put back into a field after an error; anything longer is not a valid entry anyway.
const ECHO_MAX = 200;

/** The modes with a value per participant; `even` needs none. */
export type ValueMode = Exclude<SplitMode, "even">;

/** Form field name of a participant's value for `mode`, e.g. `shares.<userId>`. */
export const valueField = (mode: ValueMode, userId: string) => `${mode}.${userId}`;

/** What was typed, to put back into the fields after an error. */
export type ExpenseFormValues = {
  description: string;
  amount: string;
  currency: string;
  spentOn: string;
  paidBy: string;
  mode: string;
  participants: string[];
  /** By field name (`valueField`). */
  values: Record<string, string>;
};

/** Error codes per field; the form maps them to translated messages. */
export type ExpenseFormErrors = {
  description?: "required" | "tooLong" | "controlCharacters";
  /** `converted_*`: the amount converted into the home currency cannot be stored (`toHomeCurrency`). */
  amount?: AmountError | "converted_zero" | "converted_too_large";
  /** `unavailable`: no exchange rate for the currency on the expense date (set by the actions). */
  currency?: "invalid" | "unavailable";
  spentOn?: "invalid";
  paidBy?: "invalid";
  mode?: "invalid";
  participants?: "none" | "invalid";
  /** Participants whose value for the chosen mode is not valid. */
  values?: string[];
  /** The values are valid one by one but do not add up. */
  split?:
    | { code: "percent_sum"; totalBasisPoints: number }
    | { code: "exact_sum"; differenceMinor: number };
};

/**
 * A checked and split expense in the currency it was entered in: `amountMinor`, the share amounts
 * and the exact parts are in `currency`. `toHomeCurrency` or `sameCurrency` (`conversion.ts`) turn
 * it into what is stored.
 */
export type ExpenseEntry = ExpenseWrite & { currency: string };

export type ExpenseFormResult =
  // `values` on success too: a later step (the conversion) can still refuse the entry.
  | { ok: true; data: ExpenseEntry; values: ExpenseFormValues }
  | { ok: false; errors: ExpenseFormErrors; values: ExpenseFormValues };

export type ExpenseFormContext = {
  /** The group's home currency, used when the form posts no currency. */
  currency: string;
  /** The currencies an expense may be entered in; amounts have at most the chosen one's digits. */
  currencies: readonly string[];
  /** Current members in join order (`listMembers`). */
  memberIds: readonly string[];
  /** Others allowed as payer or participant (people already on an edited expense). */
  formerIds?: readonly string[];
};

const descriptionSchema = z
  .string()
  .trim()
  .min(1, "required")
  .refine((text) => [...text].length <= DESCRIPTION_MAX, "tooLong")
  .refine((text) => !CONTROL_CHARACTER.test(text), "controlCharacters");

const spentOnSchema = z.iso.date().refine((date) => date >= FIRST_DATE && date <= LAST_DATE);

/** True for a date an expense can have, as `YYYY-MM-DD`. */
export function isSpentOn(value: unknown): value is string {
  return spentOnSchema.safeParse(value).success;
}

/** Today's calendar date as `YYYY-MM-DD` in the server's time zone. */
export function todayIso(now: Date = new Date()): string {
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}`;
}

/**
 * An exact part: like an amount, but 0 is allowed (someone who shares nothing). `parseAmount`
 * reports a well-formed 0 with at most the currency's decimals as `not_positive`, and a negative
 * value starts with `-`; everything else it refuses stays refused.
 */
function parseExactPart(input: string, currency: string): number | null {
  const result = parseAmount(input, currency);
  if (result.ok) return result.amountMinor;
  return result.error === "not_positive" && !input.trim().startsWith("-") ? 0 : null;
}

/** A participant's value for `mode` as the integer `splitExpense` takes, or null if not valid. */
function parseValue(mode: ValueMode, input: string, currency: string): number | null {
  switch (mode) {
    case "shares":
      return /^\s*\d{1,6}\s*$/.test(input) ? Number(input) : null;
    case "percent": {
      const result = parsePercent(input);
      return result.ok ? result.basisPoints : null;
    }
    case "exact":
      return parseExactPart(input, currency);
  }
}

function readValues(form: FormData): ExpenseFormValues {
  const text = (name: string) => {
    const value = form.get(name);
    return typeof value === "string" ? value.slice(0, ECHO_MAX) : "";
  };
  const values: Record<string, string> = {};
  for (const [name, value] of form) {
    if (/^(shares|percent|exact)\./.test(name) && typeof value === "string") {
      values[name.slice(0, ECHO_MAX)] = value.slice(0, ECHO_MAX);
    }
  }
  return {
    description: text("description"),
    amount: text("amount"),
    currency: text("currency"),
    spentOn: text("spentOn"),
    paidBy: text("paidBy"),
    mode: text("mode"),
    participants: form
      .getAll("participants")
      .filter((id): id is string => typeof id === "string")
      .map((id) => id.slice(0, ECHO_MAX)),
    values,
  };
}

/** A stored expense as far as the edit form needs it. */
export type StoredExpenseInput = {
  description: string;
  amountMinor: number;
  spentOn: string;
  paidBy: string;
  splitMode: SplitMode;
  shares: readonly { userId: string; inputValue: number | null }[];
};

/**
 * The form values that show a stored expense again: the amount and each participant's value for
 * the stored mode as plain decimals in `currency`, the currency the expense was entered in
 * (`parseExpenseForm` reads them back to the same numbers). Shares start at 1 for every person in
 * `people`, as on a new expense.
 */
export function storedFormValues(
  expense: StoredExpenseInput,
  { currency, people }: { currency: string; people: readonly string[] },
): ExpenseFormValues {
  const digits = minorDigits(currency);
  const mode = expense.splitMode;
  const values: Record<string, string> = Object.fromEntries(
    people.map((id) => [valueField("shares", id), "1"]),
  );
  if (mode !== "even") {
    for (const { userId, inputValue } of expense.shares) {
      if (inputValue === null) continue;
      values[valueField(mode, userId)] =
        mode === "shares"
          ? String(inputValue)
          : minorToDecimal(inputValue, mode === "percent" ? 2 : digits);
    }
  }
  return {
    description: expense.description,
    amount: minorToDecimal(expense.amountMinor, digits),
    currency,
    spentOn: expense.spentOn,
    paidBy: expense.paidBy,
    mode,
    participants: expense.shares.map((share) => share.userId),
    values,
  };
}

/**
 * Checks the expense form against the group: the currency must be one of `currencies` (no currency
 * posted means the home currency), the payer and every participant must be allowed (`memberIds`,
 * `formerIds`), each participant's value must fit the split mode, and the split must add up. The
 * amount and exact parts are read and split in the chosen currency. Participants are put in join
 * order before splitting, so leftover cents follow the rule in `splitExpense`.
 */
export function parseExpenseForm(form: FormData, context: ExpenseFormContext): ExpenseFormResult {
  const values = readValues(form);
  const allowed = new Set([...context.memberIds, ...(context.formerIds ?? [])]);
  const errors: ExpenseFormErrors = {};

  const description = descriptionSchema.safeParse(values.description);
  if (!description.success) {
    const message = description.error.issues[0]?.message;
    errors.description =
      message === "tooLong" || message === "controlCharacters" ? message : "required";
  }
  const posted = values.currency === "" ? context.currency : values.currency;
  const currencyOk = context.currencies.includes(posted);
  if (!currencyOk) errors.currency = "invalid";
  // An unknown currency is refused above; the amounts are still checked, with the home currency's digits.
  const currency = currencyOk ? posted : context.currency;
  const amount = parseAmount(values.amount, currency);
  if (!amount.ok) errors.amount = amount.error;
  if (!spentOnSchema.safeParse(values.spentOn).success) errors.spentOn = "invalid";
  if (!allowed.has(values.paidBy)) errors.paidBy = "invalid";
  const mode = isSplitMode(values.mode) ? values.mode : null;
  if (!mode) errors.mode = "invalid";

  const chosen = values.participants;
  if (chosen.length === 0) errors.participants = "none";
  else if (new Set(chosen).size !== chosen.length || !chosen.every((id) => allowed.has(id))) {
    errors.participants = "invalid";
  }

  const participants: { userId: string; value?: number }[] = [];
  if (mode && !errors.participants) {
    const invalid: string[] = [];
    for (const userId of inJoinOrder(chosen, context.memberIds)) {
      if (mode === "even") {
        participants.push({ userId });
        continue;
      }
      const value = parseValue(mode, values.values[valueField(mode, userId)] ?? "", currency);
      if (value === null) invalid.push(userId);
      else participants.push({ userId, value });
    }
    if (invalid.length > 0) errors.values = invalid;
  }

  if (Object.keys(errors).length > 0 || !mode || !amount.ok || !description.success) {
    return { ok: false, errors, values };
  }

  const split = splitExpense({ amountMinor: amount.amountMinor, mode, participants });
  if (!split.ok) {
    const { error } = split;
    if (error.code === "percent_sum" || error.code === "exact_sum") errors.split = error;
    else if ("userId" in error) errors.values = [error.userId];
    else errors.participants = "invalid";
    return { ok: false, errors, values };
  }
  const inputs = new Map(participants.map((p) => [p.userId, p.value ?? null]));
  return {
    ok: true,
    data: {
      description: description.data,
      amountMinor: amount.amountMinor,
      currency,
      spentOn: values.spentOn,
      paidBy: values.paidBy,
      splitMode: mode,
      shares: split.shares.map((share) => ({
        ...share,
        inputValue: inputs.get(share.userId) ?? null,
      })),
    },
    values,
  };
}
