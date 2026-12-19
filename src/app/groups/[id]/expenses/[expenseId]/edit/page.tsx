import type { Metadata } from "next";
import { getLocale, getTranslations } from "next-intl/server";
import { notFound } from "next/navigation";
import { currencyLabel } from "@/lib/currencies";
import { updateExpense } from "@/lib/expenses/actions";
import { storedFormValues } from "@/lib/expenses/expense-form";
import { getExpense } from "@/lib/expenses/queries";
import { editFormPeople } from "@/lib/expenses/records";
import { requireMembership } from "@/lib/groups/membership";
import { listMembers } from "@/lib/groups/queries";
import { expenseCurrencies } from "@/lib/rates/ecb-currencies";
import { pageTitle } from "@/lib/site";
import { getUserLabel } from "@/lib/users/display-server";
import { ExpenseForm } from "../../expense-form";

type Props = { params: Promise<{ id: string; expenseId: string }> };

/** The group and the expense; 404 for non-members and for an expense id that is not of this group. */
async function load(params: Props["params"]) {
  const { id, expenseId } = await params;
  const access = await requireMembership(id);
  const expense = await getExpense(access, expenseId);
  if (!expense) notFound();
  return { access, expense };
}

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { expense } = await load(params);
  const t = await getTranslations("EditExpense");
  return { title: pageTitle(t("title", { description: expense.description })) };
}

export default async function EditExpensePage({ params }: Props) {
  const { access, expense } = await load(params);
  const { group } = access;
  const [t, locale, members, user] = await Promise.all([
    getTranslations("EditExpense"),
    getLocale(),
    listMembers(access),
    getUserLabel(),
  ]);
  // People already on the expense stay selectable after they left the group.
  const people = editFormPeople(members, expense);

  return (
    <main className="flex flex-1 flex-col gap-4 pt-12 pb-24">
      <h1 className="text-3xl font-semibold tracking-tight break-words">
        {t("title", { description: expense.description })}
      </h1>
      <p className="text-muted-foreground break-words">{group.name}</p>
      <ExpenseForm
        action={updateExpense}
        groupId={group.id}
        expenseId={expense.id}
        home={group.currency}
        currencies={expenseCurrencies(group.currency).map((code) => ({
          code,
          label: currencyLabel(code, locale),
        }))}
        members={people.map(({ userId, email }) => ({ userId, label: user(email) }))}
        // The amount and exact parts as entered, in the currency they were entered in.
        initial={storedFormValues(
          { ...expense, amountMinor: expense.original.amountMinor },
          {
            currency: expense.original.currency,
            people: people.map((person) => person.userId),
          },
        )}
        submitLabel={t("submit")}
      />
    </main>
  );
}
