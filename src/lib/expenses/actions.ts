"use server";

import { notFound, redirect } from "next/navigation";
import { requireMembership } from "@/lib/groups/membership";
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
  parseExpenseForm,
} from "./expense-form";
import {
  deleteExpense as deleteExpenseRow,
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

/**
 * "Add expense": any member records an expense of the group, in the home currency or any currency
 * with an ECB rate. Payer and participants must be current members; the split is computed here
 * and stored with the expense, converted into the home currency.
 */
export async function createExpense(
  prev: ExpenseFormState,
  form: FormData,
): Promise<ExpenseFormState> {
  const access = await requireMembership(form.get("groupId"));
  const home = access.group.currency;
  const members = await listMembers(access);
  const result = parseExpenseForm(form, {
    currency: home,
    currencies: expenseCurrencies(home),
    memberIds: members.map((member) => member.userId),
  });
  if (!result.ok) return failed(prev, result);
  const converted = await toStored(result.data, home);
  if (!converted.ok) return failed(prev, { errors: converted.errors, values: result.values });
  await insertExpense(access, converted.data);
  redirect(`/groups/${access.group.id}`);
}

/**
 * "Save" on the edit page: any member changes an expense of the group and the split is computed
 * again. Unchanged amount, currency and date keep the stored rate and converted amount. Payer and
 * participants must be current members or people already on the expense. An expense id that is
 * malformed, unknown or of another group answers 404.
 */
export async function updateExpense(
  prev: ExpenseFormState,
  form: FormData,
): Promise<ExpenseFormState> {
  const access = await requireMembership(form.get("groupId"));
  const home = access.group.currency;
  const [members, expense] = await Promise.all([
    listMembers(access),
    getExpense(access, form.get("expenseId")),
  ]);
  if (!expense) notFound();
  const result = parseExpenseForm(form, {
    currency: home,
    currencies: expenseCurrencies(home),
    memberIds: members.map((member) => member.userId),
    formerIds: peopleOnExpense(expense).map((person) => person.userId),
  });
  if (!result.ok) return failed(prev, result);
  const converted = await toStored(result.data, home, expense);
  if (!converted.ok) return failed(prev, { errors: converted.errors, values: result.values });
  if (!(await updateExpenseRow(access, expense.id, converted.data))) notFound();
  redirect(`/groups/${access.group.id}`);
}

/** "Delete" on the confirm page: any member deletes an expense of the group; 404 for any other id. */
export async function deleteExpense(form: FormData): Promise<void> {
  const access = await requireMembership(form.get("groupId"));
  if (!(await deleteExpenseRow(access, form.get("expenseId")))) notFound();
  redirect(`/groups/${access.group.id}`);
}
