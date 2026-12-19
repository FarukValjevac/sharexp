import type { Metadata } from "next";
import { getTranslations } from "next-intl/server";
import { createExpense } from "@/lib/expenses/actions";
import { todayIso, valueField } from "@/lib/expenses/expense-form";
import { requireMembership } from "@/lib/groups/membership";
import { listMembers } from "@/lib/groups/queries";
import { minorDigits } from "@/lib/money";
import { pageTitle } from "@/lib/site";
import { ExpenseForm } from "../expense-form";

type Props = { params: Promise<{ id: string }> };

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  await requireMembership((await params).id);
  return { title: pageTitle((await getTranslations("NewExpense"))("title")) };
}

export default async function NewExpensePage({ params }: Props) {
  const access = await requireMembership((await params).id);
  const { group, user } = access;
  const [t, members] = await Promise.all([getTranslations("NewExpense"), listMembers(access)]);
  const ids = members.map((member) => member.userId);

  return (
    <main className="flex flex-1 flex-col gap-4 pt-12 pb-24">
      <h1 className="text-3xl font-semibold tracking-tight">{t("title")}</h1>
      <p className="text-muted-foreground break-words">{group.name}</p>
      <ExpenseForm
        action={createExpense}
        groupId={group.id}
        currency={group.currency}
        digits={minorDigits(group.currency)}
        members={members.map(({ userId, email }) => ({ userId, email }))}
        initial={{
          description: "",
          amount: "",
          spentOn: todayIso(),
          paidBy: user.id,
          mode: "even",
          participants: ids,
          values: Object.fromEntries(ids.map((id) => [valueField("shares", id), "1"])),
        }}
        submitLabel={t("submit")}
      />
    </main>
  );
}
