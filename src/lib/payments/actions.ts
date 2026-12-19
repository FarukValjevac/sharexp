"use server";

import { notFound, redirect } from "next/navigation";
import { listPaymentParties } from "@/lib/expenses/balance-queries";
import { requireMembership } from "@/lib/groups/membership";
import { type PaymentFormErrors, type PaymentFormValues, parsePaymentForm } from "./payment-form";
import {
  deletePayment as deletePaymentRow,
  getPayment,
  insertPayment,
  updatePayment as updatePaymentRow,
} from "./queries";
import { partiesOnPayment } from "./records";

/** Errors per field and the typed values to put back; `attempt` remounts the form with them. */
export type PaymentFormState = {
  errors: PaymentFormErrors;
  values: PaymentFormValues;
  attempt: number;
} | null;

const failed = (
  prev: PaymentFormState,
  result: { errors: PaymentFormErrors; values: PaymentFormValues },
): PaymentFormState => ({
  errors: result.errors,
  values: result.values,
  attempt: (Number(prev?.attempt) || 0) + 1,
});

/**
 * "Record payment": any member records a payment of the group. Sender and receiver must be current
 * members or former members with a balance other than zero (`listPaymentParties`).
 */
export async function createPayment(
  prev: PaymentFormState,
  form: FormData,
): Promise<PaymentFormState> {
  const access = await requireMembership(form.get("groupId"));
  const parties = await listPaymentParties(access);
  const result = parsePaymentForm(form, {
    currency: access.group.currency,
    partyIds: parties.map((party) => party.userId),
  });
  if (!result.ok) return failed(prev, result);
  await insertPayment(access, result.data);
  redirect(`/groups/${access.group.id}`);
}

/**
 * "Save" on the edit page: any member changes a payment of the group. Sender and receiver must be
 * allowed parties or the payment's own parties (who stay valid after leaving or settling). A
 * payment id that is malformed, unknown or of another group answers 404.
 */
export async function updatePayment(
  prev: PaymentFormState,
  form: FormData,
): Promise<PaymentFormState> {
  const access = await requireMembership(form.get("groupId"));
  const payment = await getPayment(access, form.get("paymentId"));
  if (!payment) notFound();
  const parties = await listPaymentParties(access, partiesOnPayment(payment));
  const result = parsePaymentForm(form, {
    currency: access.group.currency,
    partyIds: parties.map((party) => party.userId),
  });
  if (!result.ok) return failed(prev, result);
  if (!(await updatePaymentRow(access, payment.id, result.data))) notFound();
  redirect(`/groups/${access.group.id}`);
}

/** "Delete" on the confirm page: any member deletes a payment of the group; 404 for any other id. */
export async function deletePayment(form: FormData): Promise<void> {
  const access = await requireMembership(form.get("groupId"));
  if (!(await deletePaymentRow(access, form.get("paymentId")))) notFound();
  redirect(`/groups/${access.group.id}`);
}
