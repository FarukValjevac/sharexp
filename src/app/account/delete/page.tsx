import type { Metadata } from "next";
import { getLocale, getTranslations } from "next-intl/server";
import Link from "next/link";
import { Button } from "@/components/ui/button";
import { deleteMyAccount } from "@/lib/account/actions";
import { canDeleteAccount } from "@/lib/account/delete";
import { accountGroupBalances } from "@/lib/account/delete-queries";
import { requireUser } from "@/lib/auth/session";
import { formatMoney } from "@/lib/money";
import { pageTitle } from "@/lib/site";

export async function generateMetadata(): Promise<Metadata> {
  return { title: pageTitle((await getTranslations("DeleteAccount"))("title")) };
}

/**
 * Confirm step before deleting the account: a plain page with one button, so it works without
 * JavaScript. While a balance is not zero it lists those groups instead.
 */
export default async function DeleteAccountPage() {
  const user = await requireUser("/account/delete");
  const [t, locale, balances] = await Promise.all([
    getTranslations("DeleteAccount"),
    getLocale(),
    accountGroupBalances(user.id),
  ]);
  const decision = canDeleteAccount(balances);
  const back = (
    <Button asChild variant="outline">
      <Link href="/account">{t("cancel")}</Link>
    </Button>
  );

  if (!decision.allowed) {
    return (
      <main className="flex flex-1 flex-col items-start gap-4 pt-12 pb-24">
        <h1 className="text-3xl font-semibold tracking-tight">{t("refusedTitle")}</h1>
        <p>{t("refusedBody")}</p>
        <ul className="flex flex-col gap-1">
          {decision.groups.map((group) => (
            // Plain text: a former group's page is not open to the user any more.
            <li key={group.groupId} className="break-words">
              {t("refusedLine", {
                group: group.name,
                direction: group.balanceMinor < 0 ? "owe" : "owed",
                amount: formatMoney(Math.abs(group.balanceMinor), group.currency, locale),
              })}
            </li>
          ))}
        </ul>
        {back}
      </main>
    );
  }

  return (
    <main className="flex flex-1 flex-col items-start gap-4 pt-12 pb-24">
      <h1 className="text-3xl font-semibold tracking-tight">{t("title")}</h1>
      <p>{t("body")}</p>
      <div className="flex flex-wrap gap-2">
        <form action={deleteMyAccount}>
          <Button type="submit" variant="destructive">
            {t("confirm")}
          </Button>
        </form>
        {back}
      </div>
    </main>
  );
}
