// The payment form: reads and checks what was posted and turns it into a `PaymentWrite`. Pure.
import { z } from "zod";
import { FIRST_DATE, LAST_DATE } from "@/lib/expenses/expense-form";
import { CONTROL_CHARACTER } from "@/lib/groups/new-group";
import { type AmountError, minorDigits, minorToDecimal, parseAmount } from "@/lib/money";
import { NOTE_MAX, type PaymentWrite } from "./records";

// Longest text put back into a field after an error; anything longer is not a valid entry anyway.
const ECHO_MAX = 400;

/** What was typed, to put back into the fields after an error. */
export type PaymentFormValues = {
  from: string;
  to: string;
  amount: string;
  paidOn: string;
  note: string;
};

/** Error codes per field; the form maps them to translated messages. */
export type PaymentFormErrors = {
  from?: "invalid";
  to?: "invalid" | "same";
  amount?: AmountError;
  paidOn?: "invalid";
  note?: "tooLong" | "controlCharacters";
};

export type PaymentFormResult =
  | { ok: true; data: PaymentWrite }
  | { ok: false; errors: PaymentFormErrors; values: PaymentFormValues };

export type PaymentFormContext = {
  /** The group's currency: amounts have at most its minor digits. */
  currency: string;
  /** Who may send or receive the payment (`paymentParties`). */
  partyIds: readonly string[];
};

const paidOnSchema = z.iso.date().refine((date) => date >= FIRST_DATE && date <= LAST_DATE);

function readValues(form: FormData): PaymentFormValues {
  const text = (name: string) => {
    const value = form.get(name);
    return typeof value === "string" ? value.slice(0, ECHO_MAX) : "";
  };
  return {
    from: text("from"),
    to: text("to"),
    amount: text("amount"),
    paidOn: text("paidOn"),
    note: text("note"),
  };
}

/** The form values that show a stored payment again (the amount as a plain decimal). */
export function storedPaymentValues(payment: PaymentWrite, currency: string): PaymentFormValues {
  return {
    from: payment.fromUserId,
    to: payment.toUserId,
    amount: minorToDecimal(payment.amountMinor, minorDigits(currency)),
    paidOn: payment.paidOn,
    note: payment.note ?? "",
  };
}

/**
 * Checks the payment form: sender and receiver must be allowed parties and differ, the amount must
 * be positive and in range for the currency, the date valid, and the optional note at most
 * `NOTE_MAX` characters without control characters. A blank note is stored as null.
 */
export function parsePaymentForm(form: FormData, context: PaymentFormContext): PaymentFormResult {
  const values = readValues(form);
  const allowed = new Set(context.partyIds);
  const errors: PaymentFormErrors = {};

  if (!allowed.has(values.from)) errors.from = "invalid";
  if (!allowed.has(values.to)) errors.to = "invalid";
  else if (values.to === values.from) errors.to = "same";
  const amount = parseAmount(values.amount, context.currency);
  if (!amount.ok) errors.amount = amount.error;
  if (!paidOnSchema.safeParse(values.paidOn).success) errors.paidOn = "invalid";
  const note = values.note.trim();
  if ([...note].length > NOTE_MAX) errors.note = "tooLong";
  else if (CONTROL_CHARACTER.test(note)) errors.note = "controlCharacters";

  if (Object.keys(errors).length > 0 || !amount.ok) return { ok: false, errors, values };
  return {
    ok: true,
    data: {
      fromUserId: values.from,
      toUserId: values.to,
      amountMinor: amount.amountMinor,
      paidOn: values.paidOn,
      note: note === "" ? null : note,
    },
  };
}
