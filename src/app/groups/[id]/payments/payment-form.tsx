"use client";

import { useTranslations } from "next-intl";
import Link from "next/link";
import { useActionState } from "react";
import { Button } from "@/components/ui/button";
import { FIRST_DATE, LAST_DATE } from "@/lib/expenses/expense-form";
import type { PaymentFormState } from "@/lib/payments/actions";
import type { PaymentFormValues } from "@/lib/payments/payment-form";
import type { PaymentParty } from "@/lib/payments/records";
import { displayUser } from "@/lib/users/display";
import { cn } from "@/lib/utils";

const fieldClass =
  "border-input bg-background focus-visible:border-ring focus-visible:ring-ring/50 aria-invalid:border-destructive h-9 rounded-md border px-3 text-base outline-none focus-visible:ring-[3px]";
const errorClass = "text-destructive min-h-5 text-sm";

type Props = {
  action: (state: PaymentFormState, form: FormData) => Promise<PaymentFormState>;
  groupId: string;
  /** Set when editing a stored payment. */
  paymentId?: string;
  currency: string;
  /** Decimals the currency allows, for the error message. */
  digits: number;
  parties: PaymentParty[];
  /** Values the form starts with. */
  initial: PaymentFormValues;
  submitLabel: string;
};

/** From, to, amount, date and an optional note; errors show next to each field. */
export function PaymentForm({
  action,
  groupId,
  paymentId,
  currency,
  digits,
  parties,
  initial,
  submitLabel,
}: Props) {
  const t = useTranslations("PaymentForm");
  const users = useTranslations("Users");
  const [state, formAction, pending] = useActionState(action, null);
  const values = state?.values ?? initial;
  const errors = state?.errors ?? {};

  const described = (id: string, error: unknown, hint?: string) => ({
    "aria-invalid": error ? true : undefined,
    "aria-describedby": [error ? `${id}-error` : null, hint].filter(Boolean).join(" ") || undefined,
  });

  const partySelect = (name: "from" | "to", error: string | undefined) => (
    <>
      <label htmlFor={`payment-${name}`} className="text-sm font-medium">
        {t(name)}
      </label>
      <select
        id={`payment-${name}`}
        name={name}
        defaultValue={values[name]}
        {...described(`payment-${name}`, error)}
        className={fieldClass}
      >
        {parties.map((party) => (
          <option key={party.userId} value={party.userId}>
            {party.isMember || party.email === null
              ? displayUser(party.email, users("deletedMember"))
              : t("former", { email: party.email })}
          </option>
        ))}
      </select>
      <p id={`payment-${name}-error`} role="alert" className={errorClass}>
        {error && t(`error.${name}.${error}`)}
      </p>
    </>
  );

  return (
    // Remount after each failed attempt, so every field (selects included) shows the values sent.
    <form key={state?.attempt ?? 0} action={formAction} className="flex flex-col gap-3" noValidate>
      <input type="hidden" name="groupId" value={groupId} />
      {paymentId && <input type="hidden" name="paymentId" value={paymentId} />}

      {partySelect("from", errors.from)}
      {partySelect("to", errors.to)}

      <label htmlFor="payment-amount" className="text-sm font-medium">
        {t("amount", { currency })}
      </label>
      <input
        id="payment-amount"
        name="amount"
        type="text"
        inputMode="decimal"
        autoComplete="off"
        defaultValue={values.amount}
        {...described("payment-amount", errors.amount)}
        className={fieldClass}
      />
      <p id="payment-amount-error" role="alert" className={errorClass}>
        {errors.amount && t(`error.amount.${errors.amount}`, { digits })}
      </p>

      <label htmlFor="payment-date" className="text-sm font-medium">
        {t("date")}
      </label>
      <input
        id="payment-date"
        name="paidOn"
        type="date"
        min={FIRST_DATE}
        max={LAST_DATE}
        defaultValue={values.paidOn}
        {...described("payment-date", errors.paidOn)}
        className={cn(fieldClass, "w-fit")}
      />
      <p id="payment-date-error" role="alert" className={errorClass}>
        {errors.paidOn && t("error.date")}
      </p>

      <label htmlFor="payment-note" className="text-sm font-medium">
        {t("note")}
      </label>
      <input
        id="payment-note"
        name="note"
        type="text"
        autoComplete="off"
        defaultValue={values.note}
        {...described("payment-note", errors.note, "payment-note-hint")}
        className={fieldClass}
      />
      <p id="payment-note-hint" className="text-muted-foreground text-sm">
        {t("noteHint")}
      </p>
      <p id="payment-note-error" role="alert" className={errorClass}>
        {errors.note && t(`error.note.${errors.note}`)}
      </p>

      <div className="flex gap-2">
        <Button type="submit" disabled={pending}>
          {submitLabel}
        </Button>
        <Button asChild variant="outline">
          <Link href={`/groups/${groupId}`}>{t("cancel")}</Link>
        </Button>
      </div>
    </form>
  );
}
