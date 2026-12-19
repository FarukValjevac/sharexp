import type { Metadata } from "next";
import { getTranslations } from "next-intl/server";
import { notFound } from "next/navigation";
import { listPaymentParties } from "@/lib/expenses/balance-queries";
import { requireMembership } from "@/lib/groups/membership";
import { minorDigits } from "@/lib/money";
import { updatePayment } from "@/lib/payments/actions";
import { storedPaymentValues } from "@/lib/payments/payment-form";
import { getPayment } from "@/lib/payments/queries";
import { partiesOnPayment } from "@/lib/payments/records";
import { pageTitle } from "@/lib/site";
import { PaymentForm } from "../../payment-form";

type Props = { params: Promise<{ id: string; paymentId: string }> };

/** The group and the payment; 404 for non-members and for a payment id that is not of this group. */
async function load(params: Props["params"]) {
  const { id, paymentId } = await params;
  const access = await requireMembership(id);
  const payment = await getPayment(access, paymentId);
  if (!payment) notFound();
  return { access, payment };
}

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  await load(params);
  return { title: pageTitle((await getTranslations("EditPayment"))("title")) };
}

export default async function EditPaymentPage({ params }: Props) {
  const { access, payment } = await load(params);
  const { group } = access;
  const [t, parties] = await Promise.all([
    getTranslations("EditPayment"),
    // The payment's own parties stay selectable after they left the group or settled.
    listPaymentParties(access, partiesOnPayment(payment)),
  ]);

  return (
    <main className="flex flex-1 flex-col gap-4 pt-12 pb-24">
      <h1 className="text-3xl font-semibold tracking-tight">{t("title")}</h1>
      <p className="text-muted-foreground break-words">{group.name}</p>
      <PaymentForm
        action={updatePayment}
        groupId={group.id}
        paymentId={payment.id}
        currency={group.currency}
        digits={minorDigits(group.currency)}
        parties={parties}
        initial={storedPaymentValues(payment, payment.currency)}
        submitLabel={t("submit")}
      />
    </main>
  );
}
