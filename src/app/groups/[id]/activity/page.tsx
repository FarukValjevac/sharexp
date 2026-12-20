import { History } from "lucide-react";
import type { Metadata } from "next";
import { EmptyState } from "@/components/empty-state";
import { getTranslations } from "next-intl/server";
import Link from "next/link";
import { Button } from "@/components/ui/button";
import { formatCursor, parseCursor } from "@/lib/activity/feed";
import { activityPage } from "@/lib/activity/queries";
import { requireMembership } from "@/lib/groups/membership";
import { pageTitle } from "@/lib/site";
import { BackLink, PageHeading, SectionCard } from "../page-parts";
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
    <main className="flex flex-1 flex-col items-stretch gap-5 pt-8 pb-24">
      <BackLink href={`/groups/${group.id}`}>{t("back")}</BackLink>
      <PageHeading title={t("title")} subtitle={group.name} />

      <SectionCard id="entries" title={before ? t("olderEntries") : t("latest")}>
        {page.items.length === 0 ? (
          <EmptyState icon={History} title={before ? t("noOlder") : t("none")} />
        ) : (
          <ActivityList items={page.items} />
        )}
      </SectionCard>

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
