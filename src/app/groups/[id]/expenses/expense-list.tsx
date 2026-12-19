import { getLocale, getTranslations } from "next-intl/server";
import Link from "next/link";
import { Button } from "@/components/ui/button";
import type { ExpenseListItem } from "@/lib/expenses/queries";
import { formatMoney } from "@/lib/money";
import { getUserLabel } from "@/lib/users/display-server";

/** The group's expenses with amount, date, payer and edit and delete links. */
export async function ExpenseList({
  groupId,
  expenses,
}: {
  groupId: string;
  expenses: readonly ExpenseListItem[];
}) {
  const [t, locale, user] = await Promise.all([
    getTranslations("Group"),
    getLocale(),
    getUserLabel(),
  ]);
  // `spent_on` is a calendar date: format it in UTC so no time zone shifts the day.
  const spentOn = new Intl.DateTimeFormat(locale, { dateStyle: "medium", timeZone: "UTC" });

  return (
    <ul className="flex w-full flex-col divide-y">
      {expenses.map((expense) => (
        <li key={expense.id} className="flex flex-wrap items-baseline gap-x-3 gap-y-1 py-2">
          <span className="font-medium break-words">{expense.description}</span>
          <span className="tabular-nums">
            {formatMoney(expense.amountMinor, expense.currency, locale)}
            {expense.original.currency !== expense.currency &&
              ` (${formatMoney(expense.original.amountMinor, expense.original.currency, locale, "code")})`}
          </span>
          <span className="text-muted-foreground text-sm">
            {spentOn.format(new Date(`${expense.spentOn}T00:00:00Z`))}
          </span>
          {expense.original.rateDate !== expense.spentOn && (
            <span className="text-muted-foreground text-sm">
              {t("expenses.rateOf", {
                date: spentOn.format(new Date(`${expense.original.rateDate}T00:00:00Z`)),
              })}
            </span>
          )}
          <span className="text-muted-foreground text-sm break-all">
            {t("expenses.paidBy", { email: user(expense.payerEmail) })}
          </span>
          <span className="flex gap-2">
            <Button asChild variant="outline" size="sm">
              <Link
                href={`/groups/${groupId}/expenses/${expense.id}/edit`}
                aria-label={t("expenses.editLabel", { description: expense.description })}
              >
                {t("expenses.edit")}
              </Link>
            </Button>
            <Button asChild variant="outline" size="sm">
              <Link
                href={`/groups/${groupId}/expenses/${expense.id}/delete`}
                aria-label={t("expenses.deleteLabel", { description: expense.description })}
              >
                {t("expenses.delete")}
              </Link>
            </Button>
          </span>
        </li>
      ))}
    </ul>
  );
}
