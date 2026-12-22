import { getLocale, getTranslations } from "next-intl/server";
import Link from "next/link";
import { UserAvatar } from "@/components/user-avatar";
import { Button } from "@/components/ui/button";
import type { ExpenseListItem } from "@/lib/expenses/queries";
import { formatMoney } from "@/lib/money";
import { getUserLabel } from "@/lib/users/display-server";

/** The group's expenses with payer, date, amount (right-aligned) and edit and delete links. */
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
    <ul className="flex w-full flex-col divide-y-2">
      {expenses.map((expense) => {
        const payer = user(expense.payerEmail);
        const entry = {
          description: expense.description,
          date: spentOn.format(new Date(`${expense.spentOn}T00:00:00Z`)),
          amount: formatMoney(expense.amountMinor, expense.currency, locale),
        };
        return (
          <li
            key={expense.id}
            className="grid grid-cols-[auto_minmax(0,1fr)_auto] items-start gap-x-3 gap-y-2 py-3"
          >
            <UserAvatar userId={expense.paidBy} label={payer} className="mt-0.5" />
            <div className="flex min-w-0 flex-col gap-0.5">
              <span data-slot="expense-description" className="font-bold break-words">
                {expense.description}
              </span>
              <span className="text-muted-foreground text-sm break-all">
                {t("expenses.paidBy", { name: payer })}
              </span>
              <span className="text-muted-foreground flex flex-wrap gap-x-2 text-sm">
                <span>{entry.date}</span>
                {expense.original.rateDate !== expense.spentOn && (
                  <span>
                    {t("expenses.rateOf", {
                      date: spentOn.format(new Date(`${expense.original.rateDate}T00:00:00Z`)),
                    })}
                  </span>
                )}
              </span>
            </div>
            <span className="flex flex-col items-end text-right tabular-nums">
              <span className="font-extrabold whitespace-nowrap">{entry.amount}</span>
              {expense.original.currency !== expense.currency && (
                <span className="text-muted-foreground text-xs font-semibold whitespace-nowrap">
                  {` (${formatMoney(expense.original.amountMinor, expense.original.currency, locale, "code")})`}
                </span>
              )}
            </span>
            <span className="col-span-full flex flex-wrap justify-end gap-2 sm:col-span-1 sm:col-start-2 sm:justify-start">
              <Button asChild variant="outline" size="sm">
                <Link
                  href={`/groups/${groupId}/expenses/${expense.id}/edit`}
                  aria-label={t("expenses.editLabel", entry)}
                >
                  {t("expenses.edit")}
                </Link>
              </Button>
              <Button asChild variant="outline" size="sm">
                <Link
                  href={`/groups/${groupId}/expenses/${expense.id}/delete`}
                  aria-label={t("expenses.deleteLabel", entry)}
                >
                  {t("expenses.delete")}
                </Link>
              </Button>
            </span>
          </li>
        );
      })}
    </ul>
  );
}
