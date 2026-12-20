"use client";

import { useTranslations } from "next-intl";
import Link from "next/link";
import { useActionState } from "react";
import { Button } from "@/components/ui/button";
import type { CurrencyOption } from "@/lib/currencies";
import { createGroup } from "@/lib/groups/actions";

const fieldClass =
  "border-input bg-background focus-visible:border-ring focus-visible:ring-ring/50 aria-invalid:border-destructive h-11 w-full min-w-0 rounded-md border-2 px-3 text-base outline-none focus-visible:ring-[3px]";

/** Name and home currency; errors are shown as text under each field and announced. */
export function NewGroupForm({
  currencies,
  defaultCurrency,
}: {
  currencies: CurrencyOption[];
  defaultCurrency: string;
}) {
  const t = useTranslations("NewGroup");
  const [state, action, pending] = useActionState(createGroup, null);
  const nameError = state?.errors.name;
  const currencyError = state?.errors.currency;

  return (
    <form action={action} className="flex w-full flex-col gap-2" noValidate>
      <label htmlFor="group-name" className="text-sm font-bold">
        {t("nameLabel")}
      </label>
      <input
        id="group-name"
        name="name"
        type="text"
        required
        autoComplete="off"
        defaultValue={state?.name}
        aria-invalid={nameError ? true : undefined}
        aria-describedby={nameError ? "group-name-error group-name-hint" : "group-name-hint"}
        className={fieldClass}
      />
      <p id="group-name-hint" className="text-muted-foreground text-sm">
        {t("nameHint")}
      </p>
      <p id="group-name-error" role="alert" className="text-destructive min-h-5 text-sm">
        {nameError && t(`error.${nameError}`)}
      </p>

      <label htmlFor="group-currency" className="text-sm font-bold">
        {t("currencyLabel")}
      </label>
      <select
        id="group-currency"
        name="currency"
        required
        // React resets the form after the action and a select falls back to the option it was
        // mounted with, so remount it with the submitted currency to keep the choice.
        key={state?.currency ?? defaultCurrency}
        defaultValue={state?.currency ?? defaultCurrency}
        aria-invalid={currencyError ? true : undefined}
        aria-describedby={
          currencyError ? "group-currency-error group-currency-hint" : "group-currency-hint"
        }
        className={fieldClass}
      >
        {currencies.map((currency) => (
          <option key={currency.code} value={currency.code}>
            {currency.label}
          </option>
        ))}
      </select>
      <p id="group-currency-hint" className="text-muted-foreground text-sm">
        {t("currencyHint")}
      </p>
      <p id="group-currency-error" role="alert" className="text-destructive min-h-5 text-sm">
        {currencyError && t(`error.${currencyError}`)}
      </p>

      <div className="flex flex-wrap gap-3">
        <Button type="submit" disabled={pending}>
          {t("submit")}
        </Button>
        <Button asChild variant="outline">
          <Link href="/">{t("cancel")}</Link>
        </Button>
      </div>
    </form>
  );
}
