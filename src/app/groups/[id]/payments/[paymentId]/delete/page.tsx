import type { Metadata } from "next";
import { getLocale, getTranslations } from "next-intl/server";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Button } from "@/components/ui/button";
import { requireMembership } from "@/lib/groups/membership";
import { formatMoney } from "@/lib/money";
import { deletePayment } from "@/lib/payments/actions";
import { getPayment } from "@/lib/payments/queries";
import { pageTitle } from "@/lib/site";
import { getUserLabel } from "@/lib/users/display-server";
import { ConfirmPanel } from "../../../page-parts";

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
  return { title: pageTitle((await getTranslations("DeletePayment"))("title")) };
}

/** Confirm step before deleting: a plain page with one button, so it works without JavaScript. */
export default async function DeletePaymentPage({ params }: Props) {
  const { access, payment } = await load(params);
  const { group } = access;
  const [t, locale, user] = await Promise.all([
    getTranslations("DeletePayment"),
    getLocale(),
    getUserLabel(),
  ]);

  return (
    <ConfirmPanel
      title={t("title")}
      subtitle={group.name}
      action={
        <form action={deletePayment}>
          <input type="hidden" name="groupId" value={group.id} />
          <input type="hidden" name="paymentId" value={payment.id} />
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
          from: user(payment.fromEmail),
          to: user(payment.toEmail),
          amount: formatMoney(payment.amountMinor, payment.currency, locale),
        })}
      </p>
    </ConfirmPanel>
  );
}
