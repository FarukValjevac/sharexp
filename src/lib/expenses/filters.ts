// The expense search: reads the filters from the URL query and checks them. Pure.
import { z } from "zod";
import { isCurrencyCode } from "@/lib/currencies";
import { CONTROL_CHARACTER } from "@/lib/groups/new-group";
import type { UserEmail } from "@/lib/users/display";
import { DESCRIPTION_MAX, FIRST_DATE, LAST_DATE } from "./expense-form";

/** The query parameters of `/groups/[id]/expenses`, in form order. */
export const FILTER_FIELDS = ["q", "payer", "participant", "from", "to", "currency"] as const;
export type FilterField = (typeof FILTER_FIELDS)[number];

/** Checked filters; a filter that is absent or was not valid is left out. */
export type ExpenseFilters = {
  /** Case-insensitive part of the description, trimmed. */
  q?: string;
  /** User id of the payer. */
  payer?: string;
  /** User id of someone with a share. */
  participant?: string;
  /** First `spent_on` date, inclusive, `YYYY-MM-DD`. */
  from?: string;
  /** Last `spent_on` date, inclusive, `YYYY-MM-DD`. */
  to?: string;
  /** The currency the expense was entered in (`original_currency`). */
  currency?: string;
};

/** Error codes per field; the page maps them to translated messages. */
export type FilterErrors = {
  q?: "tooLong" | "controlCharacters";
  payer?: "invalid";
  participant?: "invalid";
  from?: "invalid";
  /** `beforeFrom`: the end date lies before the start date; both dates are ignored then. */
  to?: "invalid" | "beforeFrom";
  currency?: "invalid";
};

export type ParsedFilters = {
  filters: ExpenseFilters;
  errors: FilterErrors;
  /** What the form shows again: the search text as typed, every other field only when valid. */
  values: Record<FilterField, string>;
};

export type FilterContext = {
  /** User ids that may be chosen as payer or participant (members and people on expenses). */
  people: readonly string[];
};

type SearchParams = Record<string, string | string[] | undefined>;

// Longest search text put back into the field; anything longer is refused anyway.
const ECHO_MAX = 200;
const dateSchema = z.iso.date().refine((date) => date >= FIRST_DATE && date <= LAST_DATE);
const userIdSchema = z.uuid();

/** The first value of a parameter, trimmed; a repeated parameter counts by its first value. */
function first(params: SearchParams, name: FilterField): string {
  const value = params[name];
  const text = Array.isArray(value) ? value[0] : value;
  return typeof text === "string" ? text.trim() : "";
}

/**
 * Reads the filters from the query of the search page. Empty parameters are no filter; invalid
 * ones are ignored and reported in `errors`, so a hand-edited or old link never fails.
 */
export function parseExpenseFilters(params: SearchParams, context: FilterContext): ParsedFilters {
  const filters: ExpenseFilters = {};
  const errors: FilterErrors = {};
  const values = Object.fromEntries(FILTER_FIELDS.map((field) => [field, ""])) as Record<
    FilterField,
    string
  >;

  const q = first(params, "q");
  values.q = q.slice(0, ECHO_MAX);
  if (q) {
    if (CONTROL_CHARACTER.test(q)) errors.q = "controlCharacters";
    else if ([...q].length > DESCRIPTION_MAX) errors.q = "tooLong";
    else filters.q = q;
  }

  const people = new Set(context.people.map((id) => id.toLowerCase()));
  for (const field of ["payer", "participant"] as const) {
    const raw = first(params, field);
    if (!raw) continue;
    const id = raw.toLowerCase();
    if (userIdSchema.safeParse(id).success && people.has(id)) {
      filters[field] = id;
      values[field] = id;
    } else {
      errors[field] = "invalid";
    }
  }

  for (const field of ["from", "to"] as const) {
    const raw = first(params, field);
    if (!raw) continue;
    if (dateSchema.safeParse(raw).success) {
      filters[field] = raw;
      values[field] = raw;
    } else {
      errors[field] = "invalid";
    }
  }
  if (filters.from && filters.to && filters.to < filters.from) {
    errors.to = "beforeFrom";
    delete filters.from;
    delete filters.to;
  }

  const currency = first(params, "currency").toUpperCase();
  if (currency) {
    if (isCurrencyCode(currency)) {
      filters.currency = currency;
      values.currency = currency;
    } else {
      errors.currency = "invalid";
    }
  }

  return { filters, errors, values };
}

/** True when at least one filter applies. */
export function hasFilters(filters: ExpenseFilters): boolean {
  return Object.values(filters).some((value) => value !== undefined);
}

/**
 * A `LIKE` pattern that matches `text` anywhere, with `%`, `_` and the escape character `\`
 * escaped, so they match themselves.
 */
export function containsPattern(text: string): string {
  return `%${text.replace(/[\\%_]/g, (char) => `\\${char}`)}%`;
}

/** The currencies the search offers: those used in the group, the home currency and a chosen one. */
export function currencyChoices(used: readonly string[], home: string, chosen?: string): string[] {
  const codes = new Set([home, ...used]);
  if (chosen) codes.add(chosen);
  return [...codes].sort();
}

export type FilterPerson = { userId: string; email: UserEmail; isMember: boolean };

type Person = { userId: string; email: UserEmail };

// By email; deleted accounts (no email) last, by user id.
const sortKey = ({ userId, email }: Person) => (email === null ? `1${userId}` : `0${email}`);

/**
 * The people the payer and participant filters offer: current members in join order, then people
 * on the group's expenses who are no longer members, by email (deleted accounts last).
 */
export function filterPeople(
  members: readonly Person[],
  onExpenses: readonly Person[],
): FilterPerson[] {
  const memberIds = new Set(members.map((member) => member.userId));
  const former = onExpenses
    .filter((person) => !memberIds.has(person.userId))
    .filter((person, index, list) => list.findIndex((p) => p.userId === person.userId) === index)
    .sort((a, b) => (sortKey(a) < sortKey(b) ? -1 : sortKey(a) > sortKey(b) ? 1 : 0));
  return [
    ...members.map(({ userId, email }) => ({ userId, email, isMember: true })),
    ...former.map(({ userId, email }) => ({ userId, email, isMember: false })),
  ];
}
