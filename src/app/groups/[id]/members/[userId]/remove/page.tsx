import type { Metadata } from "next";
import { getTranslations } from "next-intl/server";
import Link from "next/link";
import { notFound } from "next/navigation";
import { z } from "zod";
import { Button } from "@/components/ui/button";
import { removeMember } from "@/lib/groups/actions";
import { canRemoveMember } from "@/lib/groups/leave";
import { type GroupAccess, requireMembership } from "@/lib/groups/membership";
import { findMember, type GroupMember } from "@/lib/groups/queries";
import { pageTitle } from "@/lib/site";
import { getUserLabel } from "@/lib/users/display-server";

type Props = { params: Promise<{ id: string; userId: string }> };

const userIdSchema = z.uuid();

/**
 * The member the creator asks to remove. 404 for anyone but the creator, for the creator
 * themselves and for an id that is not a member of the group.
 */
async function load(
  params: Props["params"],
): Promise<{ access: GroupAccess; member: GroupMember }> {
  const { id, userId } = await params;
  const access = await requireMembership(id);
  const parsed = userIdSchema.safeParse(userId);
  if (!parsed.success) notFound();
  const target = parsed.data.toLowerCase();
  if (!canRemoveMember(access, target)) notFound();
  const member = await findMember(access, target);
  if (!member) notFound();
  return { access, member };
}

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { access, member } = await load(params);
  const [t, user] = await Promise.all([getTranslations("RemoveMember"), getUserLabel()]);
  return { title: pageTitle(t("title", { email: user(member.email), group: access.group.name })) };
}

/** Confirm step before removing a member: a plain page with one button, so it works without JavaScript. */
export default async function RemoveMemberPage({ params }: Props) {
  const { access, member } = await load(params);
  const { group } = access;
  const [t, user] = await Promise.all([getTranslations("RemoveMember"), getUserLabel()]);

  return (
    <main className="flex flex-1 flex-col items-start gap-4 pt-12 pb-24">
      <h1 className="text-3xl font-semibold tracking-tight break-words">
        {t("title", { email: user(member.email), group: group.name })}
      </h1>
      <p>{t("body")}</p>
      <div className="flex flex-wrap gap-2">
        <form action={removeMember}>
          <input type="hidden" name="groupId" value={group.id} />
          <input type="hidden" name="userId" value={member.userId} />
          <Button type="submit" variant="destructive">
            {t("confirm")}
          </Button>
        </form>
        <Button asChild variant="outline">
          <Link href={`/groups/${group.id}`}>{t("cancel")}</Link>
        </Button>
      </div>
    </main>
  );
}
