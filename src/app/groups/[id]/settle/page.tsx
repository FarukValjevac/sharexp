import type { Metadata } from "next";
import { getLocale, getTranslations } from "next-intl/server";
import { ArrowRight } from "lucide-react";
import Link from "next/link";
import { redirect } from "next/navigation";
import { UserAvatar } from "@/components/user-avatar";
import { Button } from "@/components/ui/button";
import { requireMembership } from "@/lib/groups/membership";
import { formatMoney } from "@/lib/money";
import { markTransferPaid } from "@/lib/settle/actions";
import { groupSuggestions } from "@/lib/settle/queries";
import {
  canMarkPaid,
  findSuggestion,
  parseTransferChoice,
  STALE_NOTICE,
  type SuggestionPerson,
  TOO_LARGE_NOTICE,
} from "@/lib/settle/suggestions";
import { pageTitle } from "@/lib/site";
import { getUserLabel } from "@/lib/users/display-server";
import { ConfirmPanel } from "../page-parts";
import { ConfirmButton } from "./confirm-button";

type Props = {
  params: Promise<{ id: string }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
};

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  await requireMembership((await params).id);
  return { title: pageTitle((await getTranslations("SettleUp"))("title")) };
}

/**
 * Confirm step before marking a suggested transfer as paid: a plain page with one button, so it
 * works without JavaScript. A transfer that is no longer suggested goes back to the group page.
 */
export default async function SettleUpPage({ params, searchParams }: Props) {
  const access = await requireMembership((await params).id);
  const { group } = access;
  const query = await searchParams;
  const [t, user, locale, suggestions] = await Promise.all([
    getTranslations("SettleUp"),
    getUserLabel(),
    getLocale(),
    groupSuggestions(access),
  ]);
  const suggestion = findSuggestion(
    suggestions,
    parseTransferChoice({ from: query.from, to: query.to, amount: query.amount }),
  );
  if (!suggestion) redirect(`/groups/${group.id}?notice=${STALE_NOTICE}`);
  if (!canMarkPaid(suggestion)) redirect(`/groups/${group.id}?notice=${TOO_LARGE_NOTICE}`);
  const { from, to, amountMinor } = suggestion;
  const person = ({ email, isMember }: SuggestionPerson) =>
    isMember || email === null ? user(email) : t("former", { email });

  return (
    <ConfirmPanel
      title={t("title")}
      subtitle={group.name}
      action={
        <form action={markTransferPaid}>
          <input type="hidden" name="groupId" value={group.id} />
          <input type="hidden" name="from" value={from.userId} />
          <input type="hidden" name="to" value={to.userId} />
          <input type="hidden" name="amount" value={amountMinor} />
          <ConfirmButton label={t("confirm")} />
        </form>
      }
      back={
        <Button asChild variant="outline">
          <Link href={`/groups/${group.id}`}>{t("cancel")}</Link>
        </Button>
      }
    >
      <div className="bg-muted flex flex-wrap items-center justify-center gap-3 rounded-lg p-4">
        <span className="flex min-w-0 items-center gap-2 font-bold">
          <UserAvatar userId={from.userId} label={person(from)} />
          <span className="break-all">{person(from)}</span>
        </span>
        <ArrowRight aria-hidden className="size-5 shrink-0" />
        <span className="flex min-w-0 items-center gap-2 font-bold">
          <UserAvatar userId={to.userId} label={person(to)} />
          <span className="break-all">{person(to)}</span>
        </span>
      </div>
      <p>
        {t("body", {
          from: person(from),
          to: person(to),
          amount: formatMoney(amountMinor, group.currency, locale),
        })}
      </p>
    </ConfirmPanel>
  );
}
