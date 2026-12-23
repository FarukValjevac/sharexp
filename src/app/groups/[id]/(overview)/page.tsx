import { ArrowRight, Banknote, CircleCheck, History, Receipt } from "lucide-react";
import type { Metadata } from "next";
import { getLocale, getTranslations } from "next-intl/server";
import Link from "next/link";
import { Amount } from "@/components/amount";
import { CopyButton } from "@/components/copy-button";
import { EmptyState } from "@/components/empty-state";
import { UserAvatar } from "@/components/user-avatar";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { activityPage } from "@/lib/activity/queries";
import { amountTone } from "@/lib/amount";
import { currencyLabel } from "@/lib/currencies";
import { groupBalances } from "@/lib/expenses/balance-queries";
import { countExpenses, expensePage } from "@/lib/expenses/queries";
import { revokeInviteLink } from "@/lib/groups/actions";
import { getActiveInvite } from "@/lib/groups/invite-queries";
import { canRevokeInvite, invitePath } from "@/lib/groups/invites";
import { canLeaveGroup, canRemoveMember } from "@/lib/groups/leave";
import { requireMembership } from "@/lib/groups/membership";
import { listMembers } from "@/lib/groups/queries";
import { appUrl } from "@/lib/mail-config";
import { formatMoney } from "@/lib/money";
import { listPayments } from "@/lib/payments/queries";
import {
  canMarkPaid,
  STALE_NOTICE,
  settleNotice,
  settlePath,
  settleSuggestions,
  type SuggestionPerson,
} from "@/lib/settle/suggestions";
import { pageTitle } from "@/lib/site";
import { getUserLabel } from "@/lib/users/display-server";
import { cn } from "@/lib/utils";
import { ActivityList } from "../activity/activity-list";
import { ExpenseList } from "../expenses/expense-list";
import { BackLink, fieldClass, labelClass, PageHeading, SectionCard } from "../page-parts";

/** Entries of the activity feed the group page shows; the rest are on the activity page. */
const PREVIEW_LENGTH = 10;
/** Expenses the group page shows; the rest are on the expense list. */
const LATEST_EXPENSES = 20;

// Whole class names, so Tailwind finds them. The words carry the meaning; colour only adds to it.
const TONE_TEXT = {
  positive: "text-positive-foreground",
  negative: "text-negative-foreground",
  neutral: "text-muted-foreground",
} as const;

type Props = {
  params: Promise<{ id: string }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
};

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { group } = await requireMembership((await params).id);
  // The page shows the invite link; never send it on to other sites.
  return { title: pageTitle(group.name), referrer: "no-referrer" };
}

/** Builds the absolute invite link from `APP_URL`, never from request headers. */
function inviteUrl(token: string): string {
  return `${appUrl()}${invitePath(token)}`;
}

export default async function GroupPage({ params, searchParams }: Props) {
  const access = await requireMembership((await params).id);
  const notice = settleNotice((await searchParams).notice);
  const { group, user } = access;
  const members = await listMembers(access);
  const [t, label, locale, invite, balances, expenses, expenseCount, payments, activity] =
    await Promise.all([
      getTranslations("Group"),
      getUserLabel(),
      getLocale(),
      getActiveInvite(access),
      groupBalances(access, { members }),
      expensePage(access, { limit: LATEST_EXPENSES }),
      countExpenses(access),
      listPayments(access),
      activityPage(access, { limit: PREVIEW_LENGTH }),
    ]);
  const suggestions = settleSuggestions(balances);
  const person = ({ email, isMember }: SuggestionPerson) =>
    isMember || email === null ? label(email) : t("settle.former", { email });
  const mine = balances.find((line) => line.userId === user.id)?.balanceMinor ?? 0;
  const leave = canLeaveGroup(access, mine);
  // The server's time zone, named, until users can pick their own.
  const inviteExpiry = new Intl.DateTimeFormat(locale, {
    year: "numeric",
    month: "short",
    day: "numeric",
    hour: "numeric",
    minute: "2-digit",
    timeZoneName: "short",
  }).format(invite.expiresAt);
  const currency = currencyLabel(group.currency, locale);
  const money = (amountMinor: number) => formatMoney(amountMinor, group.currency, locale);
  // `spent_on` is a calendar date: format it in UTC so no time zone shifts the day.
  const spentOn = new Intl.DateTimeFormat(locale, { dateStyle: "medium", timeZone: "UTC" });
  const inviteLink = inviteUrl(invite.token);

  return (
    <main className="flex flex-1 flex-col items-stretch gap-5 pt-8 pb-24">
      <BackLink href="/">{t("allGroups")}</BackLink>
      <div className="flex flex-wrap items-end justify-between gap-3">
        <PageHeading title={group.name} subtitle={t("currency", { currency })} />
        <Button asChild variant="outline" size="sm">
          {/* A plain link: the route handler answers with a download, not a page. */}
          <a href={`/groups/${group.id}/export.csv`} download>
            {t("exportCsv")}
          </a>
        </Button>
      </div>
      {notice && (
        <p
          role="alert"
          className="bg-warning-soft text-warning-foreground rounded-lg border-2 border-current px-4 py-3 font-semibold"
        >
          {notice === STALE_NOTICE ? t("settle.stale") : t("settle.tooLarge")}
        </p>
      )}

      <div className="bg-card flex flex-wrap items-center justify-between gap-4 rounded-xl border-2 p-5 shadow-sm">
        <div className="flex flex-col gap-1">
          <p className="text-muted-foreground text-sm font-bold tracking-wide uppercase">
            {t("summary.title")}
          </p>
          <Amount
            amountMinor={mine}
            currency={group.currency}
            locale={locale}
            pill
            className="items-start text-left text-2xl"
            word={t(mine > 0 ? "summary.owed" : mine < 0 ? "summary.owe" : "summary.settled")}
          />
        </div>
        <p className="text-muted-foreground flex flex-wrap gap-x-4 text-sm font-semibold">
          <span>{t("summary.members", { count: members.length })}</span>
          <span>{t("summary.expenses", { count: expenseCount })}</span>
        </p>
      </div>

      <div className="grid min-w-0 gap-5 lg:grid-cols-2">
        <SectionCard id="balances" title={t("balances.title")}>
          <ul className="flex w-full flex-col divide-y-2">
            {balances.map((line) => (
              <li
                key={line.userId}
                className="grid grid-cols-[auto_minmax(0,1fr)_auto] items-center gap-3 py-2.5"
              >
                <UserAvatar userId={line.userId} label={label(line.email)} />
                <span className="flex min-w-0 flex-wrap items-center gap-x-2 gap-y-1">
                  <span className="font-semibold break-all">{label(line.email)}</span>
                  {line.userId === user.id && (
                    <span className="text-muted-foreground text-sm">({t("you")})</span>
                  )}
                  {!line.isMember && line.email !== null && (
                    <Badge variant="secondary">{t("balances.former")}</Badge>
                  )}
                </span>
                <span
                  className={cn(
                    "text-right font-bold tabular-nums",
                    TONE_TEXT[amountTone(line.balanceMinor)],
                  )}
                >
                  {line.balanceMinor < 0
                    ? t("balances.owes", { amount: money(-line.balanceMinor) })
                    : line.balanceMinor > 0
                      ? t("balances.owed", { amount: money(line.balanceMinor) })
                      : t("balances.settled")}
                </span>
              </li>
            ))}
          </ul>
        </SectionCard>

        <SectionCard
          id="settle"
          title={t("settle.title")}
          // The group navigation's "Settle up" item links here.
          anchor="settle-up"
          className="scroll-mt-4"
          action={
            <Button asChild variant="outline" size="sm">
              <Link href={`/groups/${group.id}/payments/new`}>{t("payments.add")}</Link>
            </Button>
          }
        >
          {suggestions.length === 0 ? (
            <EmptyState icon={CircleCheck} title={t("settle.none")} />
          ) : (
            <ul className="flex w-full flex-col gap-2">
              {suggestions.map((suggestion) => {
                const text = t("settle.entry", {
                  from: person(suggestion.from),
                  to: person(suggestion.to),
                  amount: money(suggestion.amountMinor),
                });
                return (
                  <li
                    key={`${suggestion.from.userId}-${suggestion.to.userId}`}
                    className="bg-muted flex flex-wrap items-center gap-x-3 gap-y-2 rounded-lg p-3"
                  >
                    <span className="flex items-center gap-1" aria-hidden>
                      <UserAvatar
                        userId={suggestion.from.userId}
                        label={person(suggestion.from)}
                        size="sm"
                      />
                      <ArrowRight className="size-4" />
                      <UserAvatar
                        userId={suggestion.to.userId}
                        label={person(suggestion.to)}
                        size="sm"
                      />
                    </span>
                    <span className="min-w-0 flex-1 font-semibold break-words">{text}</span>
                    {canMarkPaid(suggestion) ? (
                      <Button asChild size="sm">
                        <Link
                          href={settlePath(group.id, suggestion)}
                          aria-label={t("settle.markLabel", { transfer: text })}
                        >
                          {t("settle.mark")}
                        </Link>
                      </Button>
                    ) : (
                      <span className="text-muted-foreground text-sm">
                        {t("settle.tooLargeHint")}
                      </span>
                    )}
                  </li>
                );
              })}
            </ul>
          )}
        </SectionCard>
      </div>

      <SectionCard
        id="expenses"
        title={t("expenses.title")}
        action={
          <>
            <Button asChild variant="outline" size="sm">
              <Link href={`/groups/${group.id}/expenses`}>{t("expenses.search")}</Link>
            </Button>
            <Button asChild size="sm">
              <Link href={`/groups/${group.id}/expenses/new`}>{t("expenses.add")}</Link>
            </Button>
          </>
        }
      >
        {expenses.items.length === 0 ? (
          <EmptyState icon={Receipt} title={t("expenses.none")} />
        ) : (
          <ExpenseList groupId={group.id} expenses={expenses.items} />
        )}
        {expenses.older && (
          <div>
            <Button asChild variant="outline" size="sm">
              <Link href={`/groups/${group.id}/expenses`}>
                {t("expenses.all", { count: expenseCount })}
              </Link>
            </Button>
          </div>
        )}
      </SectionCard>

      <SectionCard id="payments" title={t("payments.title")}>
        {payments.length === 0 ? (
          <EmptyState icon={Banknote} title={t("payments.none")} />
        ) : (
          <ul className="flex w-full flex-col divide-y-2">
            {payments.map((payment) => {
              const paidOn = spentOn.format(new Date(`${payment.paidOn}T00:00:00Z`));
              const entry = {
                from: label(payment.fromEmail),
                to: label(payment.toEmail),
                amount: formatMoney(payment.amountMinor, payment.currency, locale),
              };
              return (
                <li
                  key={payment.id}
                  className="grid grid-cols-[auto_minmax(0,1fr)] items-start gap-x-3 gap-y-2 py-3"
                >
                  <UserAvatar userId={payment.fromUserId} label={entry.from} className="mt-0.5" />
                  <span className="flex min-w-0 flex-col gap-0.5">
                    <span className="font-semibold break-words">{t("payments.entry", entry)}</span>
                    <span className="text-muted-foreground text-sm">{paidOn}</span>
                    {payment.note && (
                      <span className="text-muted-foreground text-sm break-words">
                        {payment.note}
                      </span>
                    )}
                  </span>
                  <span className="col-start-2 flex flex-wrap gap-2">
                    <Button asChild variant="outline" size="sm">
                      <Link
                        href={`/groups/${group.id}/payments/${payment.id}/edit`}
                        aria-label={t("payments.editLabel", { ...entry, date: paidOn })}
                      >
                        {t("payments.edit")}
                      </Link>
                    </Button>
                    <Button asChild variant="outline" size="sm">
                      <Link
                        href={`/groups/${group.id}/payments/${payment.id}/delete`}
                        aria-label={t("payments.deleteLabel", { ...entry, date: paidOn })}
                      >
                        {t("payments.delete")}
                      </Link>
                    </Button>
                  </span>
                </li>
              );
            })}
          </ul>
        )}
      </SectionCard>

      <SectionCard
        id="activity"
        title={t("activity.title")}
        action={
          <Button asChild variant="outline" size="sm">
            <Link href={`/groups/${group.id}/activity`}>{t("activity.all")}</Link>
          </Button>
        }
      >
        {activity.items.length === 0 ? (
          <EmptyState icon={History} title={t("activity.none")} />
        ) : (
          <ActivityList items={activity.items} />
        )}
      </SectionCard>

      <div className="grid min-w-0 gap-5 lg:grid-cols-2">
        <SectionCard id="members" title={t("members")}>
          <ul className="flex flex-col divide-y-2">
            {members.map((member) => (
              <li key={member.userId} className="flex flex-wrap items-center gap-2 py-2">
                <UserAvatar userId={member.userId} label={label(member.email)} size="sm" />
                <span className="min-w-0 font-semibold break-all">{label(member.email)}</span>
                {member.userId === user.id && (
                  <span className="text-muted-foreground text-sm">({t("you")})</span>
                )}
                {member.isCreator && <Badge variant="secondary">{t("creator")}</Badge>}
                {canRemoveMember(access, member.userId) && (
                  <Button asChild variant="outline" size="sm" className="ms-auto">
                    <Link
                      href={`/groups/${group.id}/members/${member.userId}/remove`}
                      aria-label={t("remove.label", { name: label(member.email) })}
                    >
                      {t("remove.action")}
                    </Link>
                  </Button>
                )}
              </li>
            ))}
          </ul>
        </SectionCard>

        <SectionCard id="invite" title={t("invite.title")}>
          <p className="text-muted-foreground">{t("invite.intro")}</p>
          <label htmlFor="invite-link" className={labelClass}>
            {t("invite.linkLabel")}
          </label>
          <input
            id="invite-link"
            type="text"
            readOnly
            value={inviteLink}
            aria-describedby="invite-expiry"
            className={cn(fieldClass, "font-mono text-sm")}
          />
          <p id="invite-expiry" className="text-muted-foreground text-sm">
            {t("invite.validUntil", { date: inviteExpiry })}
          </p>
          <div>
            <CopyButton text={inviteLink} label={t("invite.copy")} />
          </div>
          {canRevokeInvite(access.role) ? (
            <form action={revokeInviteLink} className="flex flex-col items-start gap-2">
              <input type="hidden" name="groupId" value={group.id} />
              <p className="text-muted-foreground text-sm">{t("invite.revokeHint")}</p>
              <Button type="submit" variant="outline">
                {t("invite.revoke")}
              </Button>
            </form>
          ) : (
            <p className="text-muted-foreground text-sm">{t("invite.creatorRevokes")}</p>
          )}
        </SectionCard>
      </div>

      <SectionCard id="leave" title={t("leave.title")}>
        {leave.allowed ? (
          <div>
            <Button asChild variant="outline">
              <Link href={`/groups/${group.id}/leave`}>{t("leave.action")}</Link>
            </Button>
          </div>
        ) : leave.reason === "balance" ? (
          <p className="text-muted-foreground text-sm">
            {t("leave.refused.balance", {
              direction: leave.balanceMinor < 0 ? "owe" : "owed",
              amount: money(Math.abs(leave.balanceMinor)),
            })}
          </p>
        ) : (
          <p className="text-muted-foreground text-sm">{t("leave.refused.creator")}</p>
        )}
      </SectionCard>
    </main>
  );
}
