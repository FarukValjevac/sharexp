import type { Metadata } from "next";
import { getTranslations } from "next-intl/server";
import Link from "next/link";
import { Button } from "@/components/ui/button";
import { formatCursor, parseCursor } from "@/lib/activity/feed";
import { activityPage } from "@/lib/activity/queries";
import { requireMembership } from "@/lib/groups/membership";
import { pageTitle } from "@/lib/site";
import { ActivityList } from "./activity-list";

type Props = {
  params: Promise<{ id: string }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
};

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  await requireMembership((await params).id);
  return { title: pageTitle((await getTranslations("Activity"))("title")) };
}

export default async function ActivityPage({ params, searchParams }: Props) {
  const access = await requireMembership((await params).id);
  const { group } = access;
  const before = parseCursor((await searchParams).before);
  const [t, page] = await Promise.all([
    getTranslations("Activity"),
    activityPage(access, { before }),
  ]);
  const path = `/groups/${group.id}/activity`;

  return (
    <main className="flex flex-1 flex-col items-start gap-4 pt-12 pb-24">
      <Link
        href={`/groups/${group.id}`}
        className="text-muted-foreground hover:text-foreground focus-visible:ring-ring/50 rounded-sm text-sm underline-offset-4 outline-none hover:underline focus-visible:ring-[3px]"
      >
        {t("back")}
      </Link>
      <h1 className="text-3xl font-semibold tracking-tight">{t("title")}</h1>
      <p className="text-muted-foreground break-words">{group.name}</p>

      <section aria-labelledby="entries" className="flex w-full flex-col items-start gap-2">
        <h2 id="entries" className="text-xl font-semibold">
          {before ? t("olderEntries") : t("latest")}
        </h2>
        {page.items.length === 0 ? (
          <p className="text-muted-foreground">{before ? t("noOlder") : t("none")}</p>
        ) : (
          <ActivityList items={page.items} />
        )}
      </section>

      {(before || page.older) && (
        <nav aria-label={t("pages")} className="flex flex-wrap gap-2">
          {before && (
            <Button asChild variant="outline">
              <Link href={path}>{t("newest")}</Link>
            </Button>
          )}
          {page.older && (
            <Button asChild variant="outline">
              <Link href={`${path}?before=${encodeURIComponent(formatCursor(page.older))}`}>
                {t("older")}
              </Link>
            </Button>
          )}
        </nav>
      )}
    </main>
  );
}
