import type { Metadata } from "next";
import { getTranslations } from "next-intl/server";
import Link from "next/link";
import { Button } from "@/components/ui/button";
import { leaveGroup } from "@/lib/groups/actions";
import { canLeaveGroup } from "@/lib/groups/leave";
import { requireMembership } from "@/lib/groups/membership";
import { pageTitle } from "@/lib/site";

type Props = { params: Promise<{ id: string }> };

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { group } = await requireMembership((await params).id);
  return {
    title: pageTitle((await getTranslations("LeaveGroup"))("title", { group: group.name })),
  };
}

/** Confirm step before leaving: a plain page with one button, so it works without JavaScript. */
export default async function LeaveGroupPage({ params }: Props) {
  const access = await requireMembership((await params).id);
  const { group } = access;
  const [t, decision] = await Promise.all([getTranslations("LeaveGroup"), canLeaveGroup(access)]);
  const back = (
    <Button asChild variant="outline">
      <Link href={`/groups/${group.id}`}>{t("cancel")}</Link>
    </Button>
  );

  if (!decision.allowed) {
    return (
      <main className="flex flex-1 flex-col items-start gap-4 pt-12 pb-24">
        <h1 className="text-3xl font-semibold tracking-tight break-words">
          {t("refusedTitle", { group: group.name })}
        </h1>
        <p>{t(`refused.${decision.reason}`)}</p>
        {back}
      </main>
    );
  }

  return (
    <main className="flex flex-1 flex-col items-start gap-4 pt-12 pb-24">
      <h1 className="text-3xl font-semibold tracking-tight break-words">
        {t("title", { group: group.name })}
      </h1>
      <p>{t("body")}</p>
      <div className="flex flex-wrap gap-2">
        <form action={leaveGroup}>
          <input type="hidden" name="groupId" value={group.id} />
          <Button type="submit" variant="destructive">
            {t("confirm")}
          </Button>
        </form>
        {back}
      </div>
    </main>
  );
}
