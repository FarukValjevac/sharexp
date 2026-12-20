import { getLocale, getTranslations } from "next-intl/server";
import type { ActivityPage } from "@/lib/activity/queries";
import { UserAvatar } from "@/components/user-avatar";
import { formatMoney } from "@/lib/money";
import { getUserLabel } from "@/lib/users/display-server";

/** The entries of an activity page, newest first: who did what, and when. */
export async function ActivityList({ items }: Pick<ActivityPage, "items">) {
  const [t, locale, user] = await Promise.all([
    getTranslations("Group.activity"),
    getLocale(),
    getUserLabel(),
  ]);
  // The server's time zone, named, until users can pick their own.
  const happenedAt = new Intl.DateTimeFormat(locale, {
    year: "numeric",
    month: "short",
    day: "numeric",
    hour: "numeric",
    minute: "2-digit",
    timeZoneName: "short",
  });
  const money = (amountMinor: number, currency: string) =>
    formatMoney(amountMinor, currency, locale);

  return (
    <ul className="flex w-full flex-col divide-y-2">
      {items.map((item) => (
        <li
          key={`${item.type}-${item.entry.id}`}
          className="grid grid-cols-[auto_minmax(0,1fr)] items-start gap-x-3 py-2.5"
        >
          <UserAvatar
            userId={item.entry.actorId}
            label={user(item.entry.actorEmail)}
            size="sm"
            className="row-span-2 mt-0.5"
          />
          <span className="font-semibold break-words">
            {item.type === "expense"
              ? t("entry", {
                  kind: item.entry.kind,
                  email: user(item.entry.actorEmail),
                  description: item.entry.description,
                  amount: money(item.entry.amountMinor, item.entry.currency),
                })
              : item.type === "payment"
                ? t("payment", {
                    kind: item.entry.kind,
                    email: user(item.entry.actorEmail),
                    from: user(item.entry.fromEmail),
                    to: user(item.entry.toEmail),
                    amount: money(item.entry.amountMinor, item.entry.currency),
                  })
                : t("membership", {
                    kind: item.entry.kind,
                    email: user(item.entry.actorEmail),
                    // Only a removal has a subject.
                    subject: item.entry.subjectId === null ? "" : user(item.entry.subjectEmail),
                  })}
          </span>
          <time
            dateTime={item.entry.createdAt.toISOString()}
            className="text-muted-foreground text-sm"
          >
            {happenedAt.format(item.entry.createdAt)}
          </time>
        </li>
      ))}
    </ul>
  );
}
