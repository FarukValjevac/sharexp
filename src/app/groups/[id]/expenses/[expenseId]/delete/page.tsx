import type { Metadata } from "next";
import { getLocale, getTranslations } from "next-intl/server";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Button } from "@/components/ui/button";
import { deleteExpense } from "@/lib/expenses/actions";
import { getExpense } from "@/lib/expenses/queries";
import { requireMembership } from "@/lib/groups/membership";
import { formatMoney } from "@/lib/money";
import { pageTitle } from "@/lib/site";
import { getUserLabel } from "@/lib/users/display-server";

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
  const t = await getTranslations("DeleteExpense");
  return { title: pageTitle(t("title", { description: expense.description })) };
}

/** Confirm step before deleting: a plain page with one button, so it works without JavaScript. */
export default async function DeleteExpensePage({ params }: Props) {
  const { access, expense } = await load(params);
  const { group } = access;
  const [t, locale, user] = await Promise.all([
    getTranslations("DeleteExpense"),
    getLocale(),
    getUserLabel(),
  ]);

  return (
    <main className="flex flex-1 flex-col items-start gap-4 pt-12 pb-24">
      <h1 className="text-3xl font-semibold tracking-tight break-words">
        {t("title", { description: expense.description })}
      </h1>
      <p>
        {t("body", {
          amount: formatMoney(expense.amountMinor, expense.currency, locale),
          email: user(expense.payerEmail),
        })}
      </p>
      <div className="flex flex-wrap gap-2">
        <form action={deleteExpense}>
          <input type="hidden" name="groupId" value={group.id} />
          <input type="hidden" name="expenseId" value={expense.id} />
          <Button type="submit" variant="destructive">
            {t("confirm")}
          </Button>
        </form>
        <Button asChild variant="outline">
          <Link href={`/groups/${group.id}`}>{t("cancel")}</Link>
        </Button>
      </div>
    </main>
  );
}
