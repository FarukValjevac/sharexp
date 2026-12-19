"use server";

import { notFound, redirect } from "next/navigation";
import { requireMembership } from "@/lib/groups/membership";
import { listMembers } from "@/lib/groups/queries";
import { type ExpenseFormErrors, type ExpenseFormValues, parseExpenseForm } from "./expense-form";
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

/**
 * "Add expense": any member records an expense of the group. Payer and participants must be
 * current members; the split is computed here and stored with the expense.
 */
export async function createExpense(
  prev: ExpenseFormState,
  form: FormData,
): Promise<ExpenseFormState> {
  const access = await requireMembership(form.get("groupId"));
  const members = await listMembers(access);
  const result = parseExpenseForm(form, {
    currency: access.group.currency,
    memberIds: members.map((member) => member.userId),
  });
  if (!result.ok) return failed(prev, result);
  await insertExpense(access, result.data);
  redirect(`/groups/${access.group.id}`);
}

/**
 * "Save" on the edit page: any member changes an expense of the group and the split is computed
 * again. Payer and participants must be current members or people already on the expense. An
 * expense id that is malformed, unknown or of another group answers 404.
 */
export async function updateExpense(
  prev: ExpenseFormState,
  form: FormData,
): Promise<ExpenseFormState> {
  const access = await requireMembership(form.get("groupId"));
  const [members, expense] = await Promise.all([
    listMembers(access),
    getExpense(access, form.get("expenseId")),
  ]);
  if (!expense) notFound();
  const result = parseExpenseForm(form, {
    currency: access.group.currency,
    memberIds: members.map((member) => member.userId),
    formerIds: peopleOnExpense(expense).map((person) => person.userId),
  });
  if (!result.ok) return failed(prev, result);
  if (!(await updateExpenseRow(access, expense.id, result.data))) notFound();
  redirect(`/groups/${access.group.id}`);
}

/** "Delete" on the confirm page: any member deletes an expense of the group; 404 for any other id. */
export async function deleteExpense(form: FormData): Promise<void> {
  const access = await requireMembership(form.get("groupId"));
  if (!(await deleteExpenseRow(access, form.get("expenseId")))) notFound();
  redirect(`/groups/${access.group.id}`);
}
