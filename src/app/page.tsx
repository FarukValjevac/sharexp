import { ChevronRight, Plus, UsersRound } from "lucide-react";
import { getLocale, getTranslations } from "next-intl/server";
import Link from "next/link";
import { Amount } from "@/components/amount";
import { EmptyState } from "@/components/empty-state";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { type CurrentUser, getCurrentUser } from "@/lib/auth/session";
import { groupBalanceMap } from "@/lib/expenses/balance-queries";
import { listGroupsFor } from "@/lib/groups/queries";
import { APP_NAME } from "@/lib/site";

export default async function HomePage() {
  const [t, user] = await Promise.all([getTranslations("Home"), getCurrentUser()]);
  return (
    <main className="flex flex-1 flex-col gap-8 pt-12 pb-24">
      <div className="flex flex-col gap-2">
        <h1 className={user ? "text-title" : "text-display"}>{APP_NAME}</h1>
        <p className="text-muted-foreground text-lg font-semibold">{t("tagline")}</p>
      </div>
      {user ? (
        <MyGroups user={user} />
      ) : (
        <div className="bg-band text-band-foreground border-ink shadow-hard flex flex-col items-start gap-4 rounded-lg border-2 p-6 sm:p-8">
          <p className="max-w-prose text-lg">{t("signInInvite")}</p>
          <Button asChild size="lg" variant="secondary">
            <Link href="/sign-in">{t("signIn")}</Link>
          </Button>
        </div>
      )}
    </main>
  );
}

async function MyGroups({ user }: { user: CurrentUser }) {
  const [t, locale, groups] = await Promise.all([
    getTranslations("Home"),
    getLocale(),
    listGroupsFor(user.id),
  ]);
  // Balances are computed on read, one group at a time, like on the group page.
  const balances = await Promise.all(
    groups.map(async (group) => (await groupBalanceMap({ group })).get(user.id) ?? 0),
  );
  const newGroup = (
    <Button asChild>
      <Link href="/groups/new">
        <Plus aria-hidden />
        {t("newGroup")}
      </Link>
    </Button>
  );
  return (
    <section aria-labelledby="your-groups" className="flex flex-col gap-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h2 id="your-groups" className="text-heading">
          {t("yourGroups")}
        </h2>
        {groups.length > 0 && newGroup}
      </div>
      {groups.length === 0 ? (
        <EmptyState
          icon={UsersRound}
          title={t("noGroupsTitle")}
          body={t("noGroups")}
          action={newGroup}
        />
      ) : (
        <ul className="grid gap-4 md:grid-cols-2">
          {groups.map((group, i) => {
            const balance = balances[i] ?? 0;
            const word = balance > 0 ? t("owed") : balance < 0 ? t("owe") : t("settled");
            return (
              <li key={group.id}>
                <Link
                  href={`/groups/${group.id}`}
                  className="bg-card text-card-foreground border-ink shadow-xs hover:shadow-hard focus-visible:ring-ring/50 flex h-full items-center gap-4 rounded-lg border-2 p-4 transition-shadow outline-none focus-visible:ring-[3px]"
                >
                  <span className="bg-highlight text-highlight-foreground border-ink grid size-11 shrink-0 place-items-center rounded-md border-2">
                    <UsersRound aria-hidden className="size-5" />
                  </span>
                  <span className="flex min-w-0 flex-1 flex-col items-start gap-1">
                    <span className="font-bold break-words">{group.name}</span>
                    <Badge variant="outline">{group.currency}</Badge>
                  </span>
                  <Amount
                    amountMinor={balance}
                    currency={group.currency}
                    locale={locale}
                    word={word}
                  />
                  <ChevronRight aria-hidden className="text-muted-foreground size-5 shrink-0" />
                </Link>
              </li>
            );
          })}
        </ul>
      )}
    </section>
  );
}
