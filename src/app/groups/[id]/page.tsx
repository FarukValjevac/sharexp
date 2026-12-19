import type { Metadata } from "next";
import { getLocale, getTranslations } from "next-intl/server";
import Link from "next/link";
import { CopyButton } from "@/components/copy-button";
import { Button } from "@/components/ui/button";
import { currencyLabel } from "@/lib/currencies";
import { groupBalances } from "@/lib/expenses/balance-queries";
import { listActivity, listExpenses } from "@/lib/expenses/queries";
import { revokeInviteLink } from "@/lib/groups/actions";
import { getInviteToken } from "@/lib/groups/invite-queries";
import { canRevokeInvite, invitePath } from "@/lib/groups/invites";
import { canLeaveGroup, canRemoveMember } from "@/lib/groups/leave";
import { requireMembership } from "@/lib/groups/membership";
import { listMembers } from "@/lib/groups/queries";
import { appUrl } from "@/lib/mail-config";
import { formatMoney } from "@/lib/money";
import { mergeFeed } from "@/lib/payments/feed";
import { listPaymentActivity, listPayments } from "@/lib/payments/queries";
import {
  canMarkPaid,
  STALE_NOTICE,
  settleNotice,
  settlePath,
  settleSuggestions,
} from "@/lib/settle/suggestions";
import { pageTitle } from "@/lib/site";

const FEED_LENGTH = 20;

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
  const [t, locale, inviteToken, balances, expenses, payments, expenseActivity, paymentActivity] =
    await Promise.all([
      getTranslations("Group"),
      getLocale(),
      getInviteToken(access),
      groupBalances(access, { members }),
      listExpenses(access),
      listPayments(access),
      listActivity(access, FEED_LENGTH),
      listPaymentActivity(access, FEED_LENGTH),
    ]);
  const activity = mergeFeed(expenseActivity, paymentActivity, FEED_LENGTH);
  const suggestions = settleSuggestions(balances);
  const person = ({ email, isMember }: { email: string; isMember: boolean }) =>
    isMember ? email : t("settle.former", { email });
  const mine = balances.find((line) => line.userId === user.id)?.balanceMinor ?? 0;
  const leave = canLeaveGroup(access, mine);
  const currency = currencyLabel(group.currency, locale);
  const money = (amountMinor: number) => formatMoney(amountMinor, group.currency, locale);
  // `spent_on` is a calendar date: format it in UTC so no time zone shifts the day.
  const spentOn = new Intl.DateTimeFormat(locale, { dateStyle: "medium", timeZone: "UTC" });
  // The server's time zone, named, until users can pick their own.
  const happenedAt = new Intl.DateTimeFormat(locale, {
    year: "numeric",
    month: "short",
    day: "numeric",
    hour: "numeric",
    minute: "2-digit",
    timeZoneName: "short",
  });
  const inviteLink = inviteUrl(inviteToken);

  return (
    <main className="flex flex-1 flex-col items-start gap-4 pt-12 pb-24">
      <Link
        href="/"
        className="text-muted-foreground hover:text-foreground focus-visible:ring-ring/50 rounded-sm text-sm underline-offset-4 outline-none hover:underline focus-visible:ring-[3px]"
      >
        {t("allGroups")}
      </Link>
      <h1 className="text-3xl font-semibold tracking-tight break-words">{group.name}</h1>
      <p className="text-muted-foreground">{t("currency", { currency })}</p>
      {notice && (
        <p role="alert" className="border-border rounded-md border px-3 py-2">
          {notice === STALE_NOTICE ? t("settle.stale") : t("settle.tooLarge")}
        </p>
      )}

      <section aria-labelledby="expenses" className="flex w-full flex-col items-start gap-2">
        <h2 id="expenses" className="text-xl font-semibold">
          {t("expenses.title")}
        </h2>
        <Button asChild>
          <Link href={`/groups/${group.id}/expenses/new`}>{t("expenses.add")}</Link>
        </Button>
        {expenses.length === 0 ? (
          <p className="text-muted-foreground">{t("expenses.none")}</p>
        ) : (
          <ul className="flex w-full flex-col divide-y">
            {expenses.map((expense) => (
              <li key={expense.id} className="flex flex-wrap items-baseline gap-x-3 gap-y-1 py-2">
                <span className="font-medium break-words">{expense.description}</span>
                <span className="tabular-nums">
                  {formatMoney(expense.amountMinor, expense.currency, locale)}
                  {expense.original.currency !== expense.currency &&
                    ` (${formatMoney(expense.original.amountMinor, expense.original.currency, locale, "code")})`}
                </span>
                <span className="text-muted-foreground text-sm">
                  {spentOn.format(new Date(`${expense.spentOn}T00:00:00Z`))}
                </span>
                {expense.original.rateDate !== expense.spentOn && (
                  <span className="text-muted-foreground text-sm">
                    {t("expenses.rateOf", {
                      date: spentOn.format(new Date(`${expense.original.rateDate}T00:00:00Z`)),
                    })}
                  </span>
                )}
                <span className="text-muted-foreground text-sm break-all">
                  {t("expenses.paidBy", { email: expense.payerEmail })}
                </span>
                <span className="flex gap-2">
                  <Button asChild variant="outline" size="sm">
                    <Link
                      href={`/groups/${group.id}/expenses/${expense.id}/edit`}
                      aria-label={t("expenses.editLabel", { description: expense.description })}
                    >
                      {t("expenses.edit")}
                    </Link>
                  </Button>
                  <Button asChild variant="outline" size="sm">
                    <Link
                      href={`/groups/${group.id}/expenses/${expense.id}/delete`}
                      aria-label={t("expenses.deleteLabel", { description: expense.description })}
                    >
                      {t("expenses.delete")}
                    </Link>
                  </Button>
                </span>
              </li>
            ))}
          </ul>
        )}
      </section>

      <section aria-labelledby="payments" className="flex w-full flex-col items-start gap-2">
        <h2 id="payments" className="text-xl font-semibold">
          {t("payments.title")}
        </h2>
        <Button asChild>
          <Link href={`/groups/${group.id}/payments/new`}>{t("payments.add")}</Link>
        </Button>
        {payments.length === 0 ? (
          <p className="text-muted-foreground">{t("payments.none")}</p>
        ) : (
          <ul className="flex w-full flex-col divide-y">
            {payments.map((payment) => (
              <li key={payment.id} className="flex flex-wrap items-baseline gap-x-3 gap-y-1 py-2">
                <span className="break-words">
                  {t("payments.entry", {
                    from: payment.fromEmail,
                    to: payment.toEmail,
                    amount: formatMoney(payment.amountMinor, payment.currency, locale),
                  })}
                </span>
                <span className="text-muted-foreground text-sm">
                  {spentOn.format(new Date(`${payment.paidOn}T00:00:00Z`))}
                </span>
                {payment.note && (
                  <span className="text-muted-foreground text-sm break-words">{payment.note}</span>
                )}
                <span className="flex gap-2">
                  <Button asChild variant="outline" size="sm">
                    <Link
                      href={`/groups/${group.id}/payments/${payment.id}/edit`}
                      aria-label={t("payments.editLabel", {
                        from: payment.fromEmail,
                        to: payment.toEmail,
                        amount: formatMoney(payment.amountMinor, payment.currency, locale),
                      })}
                    >
                      {t("payments.edit")}
                    </Link>
                  </Button>
                  <Button asChild variant="outline" size="sm">
                    <Link
                      href={`/groups/${group.id}/payments/${payment.id}/delete`}
                      aria-label={t("payments.deleteLabel", {
                        from: payment.fromEmail,
                        to: payment.toEmail,
                        amount: formatMoney(payment.amountMinor, payment.currency, locale),
                      })}
                    >
                      {t("payments.delete")}
                    </Link>
                  </Button>
                </span>
              </li>
            ))}
          </ul>
        )}
      </section>

      <section aria-labelledby="balances" className="flex w-full flex-col items-start gap-2">
        <h2 id="balances" className="text-xl font-semibold">
          {t("balances.title")}
        </h2>
        <ul className="flex w-full flex-col gap-1">
          {balances.map((line) => (
            <li key={line.userId} className="flex flex-wrap items-baseline gap-x-2">
              <span className="break-all">{line.email}</span>
              {line.userId === user.id && (
                <span className="text-muted-foreground text-sm">({t("you")})</span>
              )}
              {!line.isMember && (
                <span className="bg-secondary text-secondary-foreground rounded-sm px-1.5 py-0.5 text-xs font-medium">
                  {t("balances.former")}
                </span>
              )}
              <span className="tabular-nums">
                {line.balanceMinor < 0
                  ? t("balances.owes", { amount: money(-line.balanceMinor) })
                  : line.balanceMinor > 0
                    ? t("balances.owed", { amount: money(line.balanceMinor) })
                    : t("balances.settled")}
              </span>
            </li>
          ))}
        </ul>
      </section>

      <section aria-labelledby="settle" className="flex w-full flex-col items-start gap-2">
        <h2 id="settle" className="text-xl font-semibold">
          {t("settle.title")}
        </h2>
        {suggestions.length === 0 ? (
          <p className="text-muted-foreground">{t("settle.none")}</p>
        ) : (
          <ul className="flex w-full flex-col divide-y">
            {suggestions.map((suggestion) => {
              const text = t("settle.entry", {
                from: person(suggestion.from),
                to: person(suggestion.to),
                amount: money(suggestion.amountMinor),
              });
              return (
                <li
                  key={`${suggestion.from.userId}-${suggestion.to.userId}`}
                  className="flex flex-wrap items-baseline gap-x-3 gap-y-1 py-2"
                >
                  <span className="break-words">{text}</span>
                  {canMarkPaid(suggestion) ? (
                    <Button asChild variant="outline" size="sm">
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
      </section>

      <section aria-labelledby="activity" className="flex w-full flex-col items-start gap-2">
        <h2 id="activity" className="text-xl font-semibold">
          {t("activity.title")}
        </h2>
        {activity.length === 0 ? (
          <p className="text-muted-foreground">{t("activity.none")}</p>
        ) : (
          <ul className="flex w-full flex-col gap-1">
            {activity.map(({ type, entry }) => (
              <li key={`${type}-${entry.id}`} className="flex flex-wrap items-baseline gap-x-3">
                <span className="break-words">
                  {type === "expense"
                    ? t("activity.entry", {
                        kind: entry.kind,
                        email: entry.actorEmail,
                        description: entry.description,
                        amount: formatMoney(entry.amountMinor, entry.currency, locale),
                      })
                    : t("activity.payment", {
                        kind: entry.kind,
                        email: entry.actorEmail,
                        from: entry.fromEmail,
                        to: entry.toEmail,
                        amount: formatMoney(entry.amountMinor, entry.currency, locale),
                      })}
                </span>
                <time
                  dateTime={entry.createdAt.toISOString()}
                  className="text-muted-foreground text-sm"
                >
                  {happenedAt.format(entry.createdAt)}
                </time>
              </li>
            ))}
          </ul>
        )}
      </section>

      <section aria-labelledby="members" className="flex w-full flex-col gap-2">
        <h2 id="members" className="text-xl font-semibold">
          {t("members")}
        </h2>
        <ul className="flex flex-col gap-1">
          {members.map((member) => (
            <li key={member.userId} className="flex flex-wrap items-center gap-2">
              <span className="break-all">{member.email}</span>
              {member.userId === user.id && (
                <span className="text-muted-foreground text-sm">({t("you")})</span>
              )}
              {member.isCreator && (
                <span className="bg-secondary text-secondary-foreground rounded-sm px-1.5 py-0.5 text-xs font-medium">
                  {t("creator")}
                </span>
              )}
              {canRemoveMember(access, member.userId) && (
                <Button asChild variant="outline" size="sm">
                  <Link
                    href={`/groups/${group.id}/members/${member.userId}/remove`}
                    aria-label={t("remove.label", { email: member.email })}
                  >
                    {t("remove.action")}
                  </Link>
                </Button>
              )}
            </li>
          ))}
        </ul>
      </section>

      <section aria-labelledby="invite" className="flex w-full flex-col gap-2">
        <h2 id="invite" className="text-xl font-semibold">
          {t("invite.title")}
        </h2>
        <p className="text-muted-foreground">{t("invite.intro")}</p>
        <label htmlFor="invite-link" className="text-sm font-medium">
          {t("invite.linkLabel")}
        </label>
        <input
          id="invite-link"
          type="text"
          readOnly
          value={inviteLink}
          className="border-input bg-background focus-visible:border-ring focus-visible:ring-ring/50 h-9 w-full max-w-xl rounded-md border px-3 font-mono text-sm outline-none focus-visible:ring-[3px]"
        />
        <CopyButton text={inviteLink} label={t("invite.copy")} />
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
      </section>

      <section aria-labelledby="leave" className="flex w-full flex-col items-start gap-2">
        <h2 id="leave" className="text-xl font-semibold">
          {t("leave.title")}
        </h2>
        {leave.allowed ? (
          <Button asChild variant="outline">
            <Link href={`/groups/${group.id}/leave`}>{t("leave.action")}</Link>
          </Button>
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
      </section>
    </main>
  );
}
