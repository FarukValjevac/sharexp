import type { Metadata } from "next";
import { getTranslations } from "next-intl/server";
import { listPaymentParties } from "@/lib/expenses/balance-queries";
import { todayIso } from "@/lib/expenses/expense-form";
import { requireMembership } from "@/lib/groups/membership";
import { minorDigits } from "@/lib/money";
import { createPayment } from "@/lib/payments/actions";
import { pageTitle } from "@/lib/site";
import { PageHeading } from "../../page-parts";
import { PaymentForm } from "../payment-form";

type Props = { params: Promise<{ id: string }> };

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  await requireMembership((await params).id);
  return { title: pageTitle((await getTranslations("NewPayment"))("title")) };
}

export default async function NewPaymentPage({ params }: Props) {
  const access = await requireMembership((await params).id);
  const { group, user } = access;
  const [t, parties] = await Promise.all([
    getTranslations("NewPayment"),
    listPaymentParties(access),
  ]);
  // The signed-in member pays the first other person by default.
  const to = parties.find((party) => party.userId !== user.id)?.userId ?? "";

  return (
    <main className="mx-auto flex w-full max-w-2xl flex-1 flex-col gap-5 pt-8 pb-24">
      <PageHeading title={t("title")} subtitle={group.name} />
      <PaymentForm
        action={createPayment}
        groupId={group.id}
        currency={group.currency}
        digits={minorDigits(group.currency)}
        parties={parties}
        initial={{ from: user.id, to, amount: "", paidOn: todayIso(), note: "" }}
        submitLabel={t("submit")}
      />
    </main>
  );
}
