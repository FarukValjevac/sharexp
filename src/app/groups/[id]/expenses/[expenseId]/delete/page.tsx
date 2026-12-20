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
import { ConfirmPanel } from "../../../page-parts";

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
    <ConfirmPanel
      title={t("title", { description: expense.description })}
      subtitle={group.name}
      action={
        <form action={deleteExpense}>
          <input type="hidden" name="groupId" value={group.id} />
          <input type="hidden" name="expenseId" value={expense.id} />
          <Button type="submit" variant="destructive">
            {t("confirm")}
          </Button>
        </form>
      }
      back={
        <Button asChild variant="outline">
          <Link href={`/groups/${group.id}`}>{t("cancel")}</Link>
        </Button>
      }
    >
      <p>
        {t("body", {
          amount: formatMoney(expense.amountMinor, expense.currency, locale),
          email: user(expense.payerEmail),
        })}
      </p>
    </ConfirmPanel>
  );
}
