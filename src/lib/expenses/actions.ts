"use server";

import { notFound, redirect } from "next/navigation";
import type { DbExecutor } from "@/db/client";
import { type GroupAccess, requireMembership, withGroupLock } from "@/lib/groups/membership";
import { listMembers } from "@/lib/groups/queries";
import { expenseCurrencies } from "@/lib/rates/ecb-currencies";
import { findRate } from "@/lib/rates/queries";
import {
  type ConvertedExpense,
  convertWithRates,
  type ExpenseOriginal,
  planConversion,
  sameCurrency,
  toHomeCurrency,
} from "./conversion";
import {
  type ExpenseEntry,
  type ExpenseFormErrors,
  type ExpenseFormValues,
  type ExpenseFormResult,
  parseExpenseForm,
} from "./expense-form";
import {
  deleteExpense as deleteExpenseRow,
  type ExpenseDetail,
  getExpense,
  insertExpense,
  updateExpense as updateExpenseRow,
} from "./queries";
import { peopleOnExpense } from "./records";

/** Errors per field and the typed values to put back; `attempt` remounts the form with them. */
export type ExpenseFormState = {
  errors: ExpenseFormErrors;
  values: ExpenseFormValues;
  attempt: number;
} | null;

const failed = (
  prev: ExpenseFormState,
  result: { errors: ExpenseFormErrors; values: ExpenseFormValues },
): ExpenseFormState => ({
  errors: result.errors,
  values: result.values,
  attempt: (Number(prev?.attempt) || 0) + 1,
});

type Stored = { amountMinor: number; currency: string; spentOn: string; original: ExpenseOriginal };

/**
 * The entered expense in the home currency `home`: as entered for the home currency (no rate), the
 * stored conversion on an edit that keeps amount, currency and date, otherwise converted with the
 * ECB rates of the expense date. No rate → a currency error; a converted total that cannot be
 * stored → an amount error.
 */
async function toStored(
  entry: ExpenseEntry,
  home: string,
  stored?: Stored,
): Promise<{ ok: true; data: ConvertedExpense } | { ok: false; errors: ExpenseFormErrors }> {
  const plan = planConversion({ entry, home, stored });
  if (plan.kind === "same") return { ok: true, data: sameCurrency(entry) };
  if (plan.kind === "unavailable") return { ok: false, errors: { currency: "unavailable" } };
  let result;
  if (plan.kind === "keep") {
    result = toHomeCurrency(entry, plan.conversion);
  } else {
    const rate = await findRate({ from: entry.currency, to: home, date: entry.spentOn });
    if (!rate.ok) return { ok: false, errors: { currency: "unavailable" } };
    result = convertWithRates(entry, home, rate);
  }
  return result.ok ? result : { ok: false, errors: { amount: result.error } };
}

/** Checks the posted form against the current members and, on an edit, the people on `expense`. */
async function checkForm(
  access: GroupAccess,
  form: FormData,
  expense?: ExpenseDetail,
  executor?: DbExecutor,
): Promise<ExpenseFormResult> {
  const members = await listMembers(access, executor);
  return parseExpenseForm(form, {
    currency: access.group.currency,
    currencies: expenseCurrencies(access.group.currency),
    memberIds: members.map((member) => member.userId),
    formerIds: expense && peopleOnExpense(expense).map((person) => person.userId),
  });
}

/**
 * "Add expense": any member records an expense of the group, in the home currency or any currency
 * with an ECB rate. Payer and participants must be current members; the split is computed here
 * and stored with the expense, converted into the home currency. The form is checked again under
 * the group's lock, because the rate lookup before it can take a while and someone may have left.
 */
export async function createExpense(
  prev: ExpenseFormState,
  form: FormData,
): Promise<ExpenseFormState> {
  const access = await requireMembership(form.get("groupId"));
  const result = await checkForm(access, form);
  if (!result.ok) return failed(prev, result);
  const converted = await toStored(result.data, access.group.currency);
  if (!converted.ok) return failed(prev, { errors: converted.errors, values: result.values });
  const saved = await withGroupLock(access, async (tx, current) => {
    const checked = await checkForm(current, form, undefined, tx);
    if (checked.ok) await insertExpense(tx, current, converted.data);
    return checked;
  });
  if (!saved.ok) return failed(prev, saved);
  redirect(`/groups/${access.group.id}`);
}

/**
 * "Save" on the edit page: any member changes an expense of the group and the split is computed
 * again. Unchanged amount, currency and date keep the stored rate and converted amount. Payer and
 * participants must be current members or people already on the expense, checked again under the
 * group's lock as in `createExpense`. An expense id that is malformed, unknown or of another group
 * answers 404.
 */
export async function updateExpense(
  prev: ExpenseFormState,
  form: FormData,
): Promise<ExpenseFormState> {
  const access = await requireMembership(form.get("groupId"));
  const expense = await getExpense(access, form.get("expenseId"));
  if (!expense) notFound();
  const result = await checkForm(access, form, expense);
  if (!result.ok) return failed(prev, result);
  const converted = await toStored(result.data, access.group.currency, expense);
  if (!converted.ok) return failed(prev, { errors: converted.errors, values: result.values });
  const saved = await withGroupLock(access, async (tx, current) => {
    const stored = await getExpense(current, expense.id, tx);
    if (!stored) notFound();
    const checked = await checkForm(current, form, stored, tx);
    if (checked.ok) await updateExpenseRow(tx, current, stored.id, converted.data);
    return checked;
  });
  if (!saved.ok) return failed(prev, saved);
  redirect(`/groups/${access.group.id}`);
}

/** "Delete" on the confirm page: any member deletes an expense of the group; 404 for any other id. */
export async function deleteExpense(form: FormData): Promise<void> {
  const access = await requireMembership(form.get("groupId"));
  const deleted = await withGroupLock(access, (tx, current) =>
    deleteExpenseRow(tx, current, form.get("expenseId")),
  );
  if (!deleted) notFound();
  redirect(`/groups/${access.group.id}`);
}
