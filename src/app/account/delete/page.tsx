import { CircleAlert, Trash2 } from "lucide-react";
import type { Metadata } from "next";
import { getLocale, getTranslations } from "next-intl/server";
import Link from "next/link";
import { FocusCard } from "@/components/focus-card";
import { Button } from "@/components/ui/button";
import { deleteMyAccount } from "@/lib/account/actions";
import { canDeleteAccount, type GroupBalance } from "@/lib/account/delete";
import { accountGroupBalances } from "@/lib/account/delete-queries";
import { requireUser } from "@/lib/auth/session";
import { formatMoney } from "@/lib/money";
import { pageTitle } from "@/lib/site";

export async function generateMetadata(): Promise<Metadata> {
  return { title: pageTitle((await getTranslations("DeleteAccount"))("title")) };
}

/**
 * Confirm step before deleting the account: a plain page with one button, so it works without
 * JavaScript. It names the former groups where a balance stays open. While a balance in a current
 * group is not zero it lists those groups instead.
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

  const balanceList = (groups: readonly GroupBalance[]) => (
    <ul className="flex w-full flex-col gap-2">
      {groups.map((group) => (
        // Plain text: a former group's page is not open to the user any more.
        <li
          key={group.groupId}
          className="bg-muted rounded-md border-2 border-transparent px-3 py-2 font-semibold break-words"
        >
          {t("balanceLine", {
            group: group.name,
            direction: group.balanceMinor < 0 ? "owe" : "owed",
            amount: formatMoney(Math.abs(group.balanceMinor), group.currency, locale),
          })}
        </li>
      ))}
    </ul>
  );

  if (!decision.allowed) {
    return (
      <FocusCard icon={CircleAlert} tone="warning">
        <h1 className="text-title">{t("refusedTitle")}</h1>
        <p className="text-muted-foreground">{t("refusedBody")}</p>
        {balanceList(decision.groups)}
        {back}
      </FocusCard>
    );
  }

  return (
    <FocusCard icon={Trash2} tone="negative">
      <h1 className="text-title">{t("title")}</h1>
      <p className="text-muted-foreground">{t("body")}</p>
      {decision.openGroups.length > 0 && (
        <>
          <p className="text-muted-foreground">{t("formerBody")}</p>
          {balanceList(decision.openGroups)}
        </>
      )}
      <div className="flex flex-wrap gap-3">
        <form action={deleteMyAccount}>
          <Button type="submit" variant="destructive">
            {t("confirm")}
          </Button>
        </form>
        {back}
      </div>
    </FocusCard>
  );
}
