"use client";

import { useFormatter, useLocale, useTranslations } from "next-intl";
import Link from "next/link";
import { useActionState, useState } from "react";
import { UserAvatar } from "@/components/user-avatar";
import { Button } from "@/components/ui/button";
import type { ExpenseFormState } from "@/lib/expenses/actions";
import {
  type ExpenseFormValues,
  FIRST_DATE,
  LAST_DATE,
  type ValueMode,
  valueField,
} from "@/lib/expenses/expense-form";
import { SPLIT_MODES } from "@/lib/expenses/split";
import { formatMoney, minorDigits } from "@/lib/money";
import { cn } from "@/lib/utils";
import { errorClass, fieldClass, labelClass } from "../page-parts";

// A participant's value field shows only for the chosen mode (CSS `:has`, no script needed).
const VALUE_MODES: { mode: ValueMode; visible: string }[] = [
  { mode: "shares", visible: "group-has-[#mode-shares:checked]/expense:flex" },
  { mode: "percent", visible: "group-has-[#mode-percent:checked]/expense:flex" },
  { mode: "exact", visible: "group-has-[#mode-exact:checked]/expense:flex" },
];

const field = "flex min-w-0 flex-col gap-1";
const fieldset = "flex min-w-0 flex-col gap-2 rounded-xl border-2 p-4 sm:col-span-2";
const legend = "px-1 text-base font-extrabold";

/** A person the form offers; `label` is their email or "Deleted member" (`getUserLabel`). */
export type ExpenseFormMember = { userId: string; label: string };

type Props = {
  action: (state: ExpenseFormState, form: FormData) => Promise<ExpenseFormState>;
  groupId: string;
  /** The expense being edited; absent when adding one. */
  expenseId?: string;
  /** The group's home currency: balances are kept in it, other currencies are converted. */
  home: string;
  /** The currencies an expense can be entered in, with their labels, sorted by code. */
  currencies: { code: string; label: string }[];
  members: ExpenseFormMember[];
  /** Values the form starts with. */
  initial: ExpenseFormValues;
  submitLabel: string;
};

/** Description, amount, date, payer, split mode and participants; errors show next to each field. */
export function ExpenseForm({
  action,
  groupId,
  expenseId,
  home,
  currencies,
  members,
  initial,
  submitLabel,
}: Props) {
  const t = useTranslations("ExpenseForm");
  const format = useFormatter();
  const locale = useLocale();
  const [state, formAction, pending] = useActionState(action, null);
  const values = state?.values ?? initial;
  const errors = state?.errors ?? {};
  // Labels and messages follow the chosen currency. This state outlives an attempt (only the
  // fields under the keyed <form> remount), which is right: it holds the currency just submitted.
  const [currency, setCurrency] = useState(values.currency || home);
  const digits = minorDigits(currency);
  const currencyError =
    errors.currency === "unavailable"
      ? t("error.currency.unavailable", {
          currency: values.currency,
          date: values.spentOn,
          home,
        })
      : errors.currency && t("error.currency.invalid");

  /** `aria-describedby` and `aria-invalid` for a field with an optional hint. */
  const described = (id: string, error: unknown, hint?: string) => ({
    "aria-invalid": error ? true : undefined,
    "aria-describedby": [error ? `${id}-error` : null, hint].filter(Boolean).join(" ") || undefined,
  });

  const splitError = errors.split
    ? errors.split.code === "percent_sum"
      ? t("error.split.percent_sum", {
          total: format.number(errors.split.totalBasisPoints / 100, { maximumFractionDigits: 2 }),
        })
      : t(errors.split.differenceMinor > 0 ? "error.split.exact_short" : "error.split.exact_over", {
          difference: formatMoney(Math.abs(errors.split.differenceMinor), currency, locale),
        })
    : null;
  const participantsError = errors.participants
    ? t(`error.participants.${errors.participants}`)
    : splitError;

  return (
    // Remount after each failed attempt, so every field (selects included) shows the values sent.
    <form
      key={state?.attempt ?? 0}
      action={formAction}
      className="group/expense bg-card grid w-full min-w-0 gap-x-4 gap-y-2 rounded-xl border-2 p-4 shadow-sm sm:grid-cols-2 sm:p-6"
      noValidate
    >
      <input type="hidden" name="groupId" value={groupId} />
      {expenseId && <input type="hidden" name="expenseId" value={expenseId} />}

      <div className={cn(field, "sm:col-span-2")}>
        <label htmlFor="expense-description" className={labelClass}>
          {t("description")}
        </label>
        <input
          id="expense-description"
          name="description"
          type="text"
          autoComplete="off"
          defaultValue={values.description}
          {...described("expense-description", errors.description)}
          className={fieldClass}
        />
        <p id="expense-description-error" role="alert" className={errorClass}>
          {errors.description && t(`error.description.${errors.description}`)}
        </p>
      </div>

      <div className={field}>
        <label htmlFor="expense-amount" className={labelClass}>
          {t("amount", { currency })}
        </label>
        <input
          id="expense-amount"
          name="amount"
          type="text"
          inputMode="decimal"
          autoComplete="off"
          defaultValue={values.amount}
          {...described("expense-amount", errors.amount)}
          className={cn(fieldClass, "text-lg font-bold tabular-nums")}
        />
        <p id="expense-amount-error" role="alert" className={errorClass}>
          {errors.amount && t(`error.amount.${errors.amount}`, { digits, home })}
        </p>
      </div>

      <div className={field}>
        <label htmlFor="expense-currency" className={labelClass}>
          {t("currency")}
        </label>
        <select
          id="expense-currency"
          name="currency"
          value={currency}
          onChange={(event) => setCurrency(event.target.value)}
          {...described("expense-currency", errors.currency, "expense-currency-hint")}
          className={fieldClass}
        >
          {currencies.map((option) => (
            <option key={option.code} value={option.code}>
              {option.label}
            </option>
          ))}
        </select>
        <p id="expense-currency-hint" className="text-muted-foreground text-sm">
          {t("currencyHint", { home })}
        </p>
        <p id="expense-currency-error" role="alert" className={errorClass}>
          {currencyError}
        </p>
      </div>

      <div className={field}>
        <label htmlFor="expense-date" className={labelClass}>
          {t("date")}
        </label>
        <input
          id="expense-date"
          name="spentOn"
          type="date"
          min={FIRST_DATE}
          max={LAST_DATE}
          defaultValue={values.spentOn}
          {...described("expense-date", errors.spentOn)}
          className={fieldClass}
        />
        <p id="expense-date-error" role="alert" className={errorClass}>
          {errors.spentOn && t("error.date")}
        </p>
      </div>

      <div className={field}>
        <label htmlFor="expense-payer" className={labelClass}>
          {t("paidBy")}
        </label>
        <select
          id="expense-payer"
          name="paidBy"
          defaultValue={values.paidBy}
          {...described("expense-payer", errors.paidBy)}
          className={fieldClass}
        >
          {members.map((member) => (
            <option key={member.userId} value={member.userId}>
              {member.label}
            </option>
          ))}
        </select>
        <p id="expense-payer-error" role="alert" className={errorClass}>
          {errors.paidBy && t("error.paidBy")}
        </p>
      </div>

      <fieldset className={fieldset} {...described("expense-mode", errors.mode)}>
        <legend className={legend}>{t("mode.legend")}</legend>
        <div className="flex flex-wrap gap-2">
          {SPLIT_MODES.map((mode) => (
            <label
              key={mode}
              className="has-[:checked]:bg-primary has-[:checked]:text-primary-foreground has-[:checked]:border-ink has-[:focus-visible]:ring-ring/50 bg-muted flex cursor-pointer items-center gap-2 rounded-md border-2 px-3 py-2 text-sm font-bold has-[:focus-visible]:ring-[3px]"
            >
              <input
                id={`mode-${mode}`}
                type="radio"
                name="mode"
                value={mode}
                defaultChecked={values.mode === mode}
                className="accent-current"
              />
              {t(`mode.${mode}`)}
            </label>
          ))}
        </div>
        <p id="expense-mode-error" role="alert" className={errorClass}>
          {errors.mode && t("error.mode")}
        </p>
      </fieldset>

      <fieldset
        className={fieldset}
        {...described("expense-participants", participantsError, "expense-participants-hint")}
      >
        <legend className={legend}>{t("participants")}</legend>
        <p id="expense-participants-hint" className="text-muted-foreground text-sm">
          {t("participantsHint")}
        </p>
        <div className="flex flex-col divide-y-2">
          {members.map((member) => {
            const invalid = errors.values?.includes(member.userId);
            const errorId = `value-${member.userId}-error`;
            return (
              <div
                key={member.userId}
                className="flex flex-wrap items-center justify-between gap-x-4 gap-y-1 py-2"
              >
                <label className="flex min-w-0 cursor-pointer items-center gap-2 font-semibold">
                  <input
                    type="checkbox"
                    name="participants"
                    value={member.userId}
                    defaultChecked={values.participants.includes(member.userId)}
                    className="size-4 shrink-0"
                  />
                  <UserAvatar userId={member.userId} label={member.label} size="sm" />
                  <span className="break-all">{member.label}</span>
                </label>
                {VALUE_MODES.map(({ mode, visible }) => {
                  const name = valueField(mode, member.userId);
                  const id = `value-${mode}-${member.userId}`;
                  return (
                    <div key={mode} className={cn("hidden items-center gap-2", visible)}>
                      <label htmlFor={id} className="text-sm font-semibold">
                        {t(`value.${mode}`, { currency })}
                        <span className="sr-only"> {t("valueFor", { email: member.label })}</span>
                      </label>
                      <input
                        id={id}
                        name={name}
                        type="text"
                        inputMode={mode === "shares" ? "numeric" : "decimal"}
                        autoComplete="off"
                        defaultValue={values.values[name] ?? ""}
                        aria-invalid={invalid && values.mode === mode ? true : undefined}
                        aria-describedby={invalid && values.mode === mode ? errorId : undefined}
                        className={cn(fieldClass, "w-28 text-right tabular-nums")}
                      />
                    </div>
                  );
                })}
                <p
                  id={errorId}
                  role="alert"
                  className={cn(errorClass, "basis-full", !invalid && "hidden")}
                >
                  {invalid && t(`error.value.${values.mode as ValueMode}`, { digits })}
                </p>
              </div>
            );
          })}
        </div>
        <p id="expense-participants-error" role="alert" className={errorClass}>
          {participantsError}
        </p>
      </fieldset>

      <div className="flex flex-wrap gap-2 pt-2 sm:col-span-2">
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
