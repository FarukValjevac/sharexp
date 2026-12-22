import { Receipt, SearchX } from "lucide-react";
import type { Metadata } from "next";
import { getLocale, getTranslations } from "next-intl/server";
import Link from "next/link";
import { EmptyState } from "@/components/empty-state";
import { Button } from "@/components/ui/button";
import { currencyLabel } from "@/lib/currencies";
import { formatExpenseCursor, parseExpenseCursor } from "@/lib/expenses/cursor";
import { FIRST_DATE, LAST_DATE } from "@/lib/expenses/expense-form";
import {
  currencyChoices,
  type FilterErrors,
  type FilterPerson,
  filterPeople,
  hasFilters,
  parseExpenseFilters,
} from "@/lib/expenses/filters";
import {
  countExpenses,
  expensePage,
  listExpenseCurrencies,
  listExpensePeople,
} from "@/lib/expenses/queries";
import { requireMembership } from "@/lib/groups/membership";
import { listMembers } from "@/lib/groups/queries";
import { pageTitle } from "@/lib/site";
import { getUserLabel } from "@/lib/users/display-server";
import { cn } from "@/lib/utils";
import { BackLink, errorClass, fieldClass, labelClass, PageHeading } from "../../page-parts";
import { ExpenseList } from "../expense-list";

type Props = {
  params: Promise<{ id: string }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
};

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  await requireMembership((await params).id);
  return { title: pageTitle((await getTranslations("ExpenseSearch"))("title")) };
}

export default async function ExpenseSearchPage({ params, searchParams }: Props) {
  const access = await requireMembership((await params).id);
  const { group } = access;
  const [t, tGroup, user, locale, members, onExpenses, usedCurrencies] = await Promise.all([
    getTranslations("ExpenseSearch"),
    getTranslations("Group"),
    getUserLabel(),
    getLocale(),
    listMembers(access),
    listExpensePeople(access),
    listExpenseCurrencies(access),
  ]);
  const query = await searchParams;
  const people = filterPeople(members, onExpenses);
  const { filters, errors, values } = parseExpenseFilters(query, {
    people: people.map((person) => person.userId),
  });
  const before = parseExpenseCursor(query.before);
  const [page, total] = await Promise.all([
    expensePage(access, { filters, before }),
    countExpenses(access, filters),
  ]);
  /** This page's address with the same filters, at the newest page or after `cursor`. */
  const pageHref = (cursor?: string) => {
    const params = Object.entries({ ...values, before: cursor ?? "" }).filter(([, v]) => v);
    const search = new URLSearchParams(params).toString();
    return `/groups/${group.id}/expenses${search && `?${search}`}`;
  };
  const currencies = currencyChoices(usedCurrencies, group.currency, filters.currency);
  const filtered = hasFilters(filters);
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
  const field = "flex min-w-0 flex-col gap-1";
  const count = t(filtered ? "count" : "countAll", { count: total });

  return (
    <main className="flex flex-1 flex-col items-stretch gap-5 pt-8 pb-24">
      <BackLink href={`/groups/${group.id}`}>{t("back")}</BackLink>
      <div className="flex flex-wrap items-end justify-between gap-3">
        <PageHeading title={t("title")} subtitle={group.name} />
        <Button asChild>
          <Link href={`/groups/${group.id}/expenses/new`}>{tGroup("expenses.add")}</Link>
        </Button>
      </div>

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
        className="bg-card grid w-full min-w-0 gap-3 rounded-xl border-2 p-4 shadow-sm sm:grid-cols-2 lg:grid-cols-4"
        noValidate
      >
        <div className={cn(field, "sm:col-span-2")}>
          <label htmlFor="filter-q" className={labelClass}>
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

        <div className={field}>
          <label htmlFor="filter-payer" className={labelClass}>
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

        <div className={field}>
          <label htmlFor="filter-participant" className={labelClass}>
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

        <div className={field}>
          <label htmlFor="filter-from" className={labelClass}>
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
            className={fieldClass}
          />
          {errorText("from")}
        </div>
        <div className={field}>
          <label htmlFor="filter-to" className={labelClass}>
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
            className={fieldClass}
          />
          {errorText("to")}
        </div>

        <div className={field}>
          <label htmlFor="filter-currency" className={labelClass}>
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

        <div className="flex flex-wrap items-end gap-3">
          <Button type="submit">{t("submit")}</Button>
          <Link
            href={`/groups/${group.id}/expenses`}
            className="focus-visible:ring-ring/50 rounded-sm py-2 text-sm font-semibold underline underline-offset-4 outline-none focus-visible:ring-[3px]"
          >
            {t("clear")}
          </Link>
        </div>
      </form>

      <section
        aria-labelledby="results"
        className="bg-card flex w-full min-w-0 flex-col gap-2 rounded-xl border-2 p-4 shadow-sm sm:p-5"
      >
        <h2 id="results" className="text-xl font-extrabold">
          {t("results")}
        </h2>
        {total === 0 ? (
          <EmptyState icon={filtered ? SearchX : Receipt} title={count} />
        ) : (
          <>
            <p className="text-muted-foreground font-semibold">{count}</p>
            {page.items.length === 0 ? (
              <EmptyState icon={Receipt} title={t("noOlder")} />
            ) : (
              <ExpenseList groupId={group.id} expenses={page.items} />
            )}
          </>
        )}
      </section>

      {(before || page.older) && (
        <nav aria-label={t("pages")} className="flex flex-wrap gap-2">
          {before && (
            <Button asChild variant="outline">
              <Link href={pageHref()}>{t("newest")}</Link>
            </Button>
          )}
          {page.older && (
            <Button asChild variant="outline">
              <Link href={pageHref(formatExpenseCursor(page.older))}>{t("older")}</Link>
            </Button>
          )}
        </nav>
      )}
    </main>
  );
}
