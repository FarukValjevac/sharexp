import type { Metadata } from "next";
import { getLocale, getTranslations } from "next-intl/server";
import Link from "next/link";
import { Button } from "@/components/ui/button";
import { currencyLabel } from "@/lib/currencies";
import { FIRST_DATE, LAST_DATE } from "@/lib/expenses/expense-form";
import {
  currencyChoices,
  type FilterErrors,
  type FilterPerson,
  filterPeople,
  hasFilters,
  parseExpenseFilters,
} from "@/lib/expenses/filters";
import { listExpenseCurrencies, listExpensePeople, listExpenses } from "@/lib/expenses/queries";
import { requireMembership } from "@/lib/groups/membership";
import { listMembers } from "@/lib/groups/queries";
import { pageTitle } from "@/lib/site";
import { getUserLabel } from "@/lib/users/display-server";
import { cn } from "@/lib/utils";
import { ExpenseList } from "./expense-list";

type Props = {
  params: Promise<{ id: string }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
};

const fieldClass =
  "border-input bg-background focus-visible:border-ring focus-visible:ring-ring/50 aria-invalid:border-destructive h-9 rounded-md border px-3 text-base outline-none focus-visible:ring-[3px]";
const errorClass = "text-destructive text-sm";

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  await requireMembership((await params).id);
  return { title: pageTitle((await getTranslations("ExpenseSearch"))("title")) };
}

export default async function ExpenseSearchPage({ params, searchParams }: Props) {
  const access = await requireMembership((await params).id);
  const { group } = access;
  const [t, user, locale, members, onExpenses, usedCurrencies] = await Promise.all([
    getTranslations("ExpenseSearch"),
    getUserLabel(),
    getLocale(),
    listMembers(access),
    listExpensePeople(access),
    listExpenseCurrencies(access),
  ]);
  const people = filterPeople(members, onExpenses);
  const { filters, errors, values } = parseExpenseFilters(await searchParams, {
    people: people.map((person) => person.userId),
  });
  const expenses = await listExpenses(access, filters);
  const currencies = currencyChoices(usedCurrencies, group.currency, filters.currency);
  // A deleted account is only ever a former member: its label says enough.
  const personLabel = ({ email, isMember }: FilterPerson) =>
    isMember || email === null ? user(email) : t("former", { email });

  /** `aria-invalid` and the error text's id for a field with an error. */
  const described = (field: keyof FilterErrors) =>
    errors[field]
      ? { "aria-invalid": true, "aria-describedby": `filter-${field}-error` }
      : { "aria-invalid": undefined };
  const errorText = (field: keyof FilterErrors) => {
    const code = errors[field];
    if (!code) return null;
    return (
      <p id={`filter-${field}-error`} className={errorClass}>
        {t(`error.${field}.${code}` as Parameters<typeof t>[0])}
      </p>
    );
  };

  return (
    <main className="flex flex-1 flex-col items-start gap-4 pt-12 pb-24">
      <Link
        href={`/groups/${group.id}`}
        className="text-muted-foreground hover:text-foreground focus-visible:ring-ring/50 rounded-sm text-sm underline-offset-4 outline-none hover:underline focus-visible:ring-[3px]"
      >
        {t("back")}
      </Link>
      <h1 className="text-3xl font-semibold tracking-tight">{t("title")}</h1>
      <p className="text-muted-foreground break-words">{group.name}</p>

      {/*
        A GET form: the filters live in the URL, so a reload or a shared link shows the same. The
        key remounts it when the filters change by a client-side navigation ("Clear filters"), as
        uncontrolled fields would otherwise keep what they showed before.
      */}
      <form
        key={new URLSearchParams(values).toString()}
        method="get"
        action={`/groups/${group.id}/expenses`}
        role="search"
        aria-label={t("title")}
        className="grid w-full max-w-xl gap-3"
        noValidate
      >
        <div className="flex flex-col gap-1">
          <label htmlFor="filter-q" className="text-sm font-medium">
            {t("q")}
          </label>
          <input
            id="filter-q"
            name="q"
            type="search"
            autoComplete="off"
            defaultValue={values.q}
            {...described("q")}
            className={fieldClass}
          />
          {errorText("q")}
        </div>

        <div className="flex flex-col gap-1">
          <label htmlFor="filter-payer" className="text-sm font-medium">
            {t("payer")}
          </label>
          <select
            id="filter-payer"
            name="payer"
            defaultValue={values.payer}
            {...described("payer")}
            className={fieldClass}
          >
            <option value="">{t("anyone")}</option>
            {people.map((person) => (
              <option key={person.userId} value={person.userId}>
                {personLabel(person)}
              </option>
            ))}
          </select>
          {errorText("payer")}
        </div>

        <div className="flex flex-col gap-1">
          <label htmlFor="filter-participant" className="text-sm font-medium">
            {t("participant")}
          </label>
          <select
            id="filter-participant"
            name="participant"
            defaultValue={values.participant}
            {...described("participant")}
            className={fieldClass}
          >
            <option value="">{t("anyone")}</option>
            {people.map((person) => (
              <option key={person.userId} value={person.userId}>
                {personLabel(person)}
              </option>
            ))}
          </select>
          {errorText("participant")}
        </div>

        <div className="flex flex-wrap gap-3">
          <div className="flex flex-col gap-1">
            <label htmlFor="filter-from" className="text-sm font-medium">
              {t("from")}
            </label>
            <input
              id="filter-from"
              name="from"
              type="date"
              min={FIRST_DATE}
              max={LAST_DATE}
              defaultValue={values.from}
              {...described("from")}
              className={cn(fieldClass, "w-fit")}
            />
            {errorText("from")}
          </div>
          <div className="flex flex-col gap-1">
            <label htmlFor="filter-to" className="text-sm font-medium">
              {t("to")}
            </label>
            <input
              id="filter-to"
              name="to"
              type="date"
              min={FIRST_DATE}
              max={LAST_DATE}
              defaultValue={values.to}
              {...described("to")}
              className={cn(fieldClass, "w-fit")}
            />
            {errorText("to")}
          </div>
        </div>

        <div className="flex flex-col gap-1">
          <label htmlFor="filter-currency" className="text-sm font-medium">
            {t("currency")}
          </label>
          <select
            id="filter-currency"
            name="currency"
            defaultValue={values.currency}
            {...described("currency")}
            className={fieldClass}
          >
            <option value="">{t("anyCurrency")}</option>
            {currencies.map((code) => (
              <option key={code} value={code}>
                {currencyLabel(code, locale)}
              </option>
            ))}
          </select>
          {errorText("currency")}
        </div>

        <div className="flex flex-wrap items-center gap-3">
          <Button type="submit">{t("submit")}</Button>
          <Link
            href={`/groups/${group.id}/expenses`}
            className="focus-visible:ring-ring/50 rounded-sm text-sm underline underline-offset-4 outline-none focus-visible:ring-[3px]"
          >
            {t("clear")}
          </Link>
        </div>
      </form>

      <section aria-labelledby="results" className="flex w-full flex-col items-start gap-2">
        <h2 id="results" className="text-xl font-semibold">
          {t("results")}
        </h2>
        <p className="text-muted-foreground">
          {hasFilters(filters)
            ? t("count", { count: expenses.length })
            : t("countAll", { count: expenses.length })}
        </p>
        {expenses.length > 0 && <ExpenseList groupId={group.id} expenses={expenses} />}
      </section>
    </main>
  );
}
