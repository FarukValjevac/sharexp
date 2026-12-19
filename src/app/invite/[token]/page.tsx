import type { Metadata } from "next";
import { getTranslations } from "next-intl/server";
import Link from "next/link";
import { redirect } from "next/navigation";
import { Button } from "@/components/ui/button";
import { signInPath } from "@/lib/auth/safe-next";
import { getCurrentUser } from "@/lib/auth/session";
import { acceptInvite } from "@/lib/groups/actions";
import { findInvite } from "@/lib/groups/invite-queries";
import { decideInvite, invitePath, isInviteTokenShaped } from "@/lib/groups/invites";
import { pageTitle } from "@/lib/site";

type Props = { params: Promise<{ token: string }> };

export async function generateMetadata(): Promise<Metadata> {
  // The token is in the URL; never send it on to other sites.
  return { title: pageTitle((await getTranslations("Invite"))("title")), referrer: "no-referrer" };
}

/**
 * Opened from an invite link. Joining needs a POST from the button, so link previews do not add
 * anyone to a group. Signed-out visitors sign in first and come back here.
 */
export default async function InvitePage({ params }: Props) {
  const { token } = await params;
  const t = await getTranslations("Invite");
  const user = await getCurrentUser();
  const lookup = isInviteTokenShaped(token) ? await findInvite(token, user?.id ?? null) : undefined;
  const decision = decideInvite(lookup, user !== null);

  if (decision.kind === "signIn") redirect(signInPath(invitePath(token)));
  if (decision.kind === "member") redirect(`/groups/${decision.groupId}`);

  if (decision.kind === "invalid") {
    return (
      <main className="flex flex-1 flex-col items-start gap-4 pt-12 pb-24">
        <h1 className="text-3xl font-semibold tracking-tight">{t("invalidTitle")}</h1>
        <p>{t("invalidBody")}</p>
        <Button asChild variant="outline">
          <Link href="/">{t("home")}</Link>
        </Button>
      </main>
    );
  }

  return (
    <main className="flex flex-1 flex-col items-start gap-4 pt-12 pb-24">
      <h1 className="text-3xl font-semibold tracking-tight break-words">
        {t("joinTitle", { group: decision.groupName })}
      </h1>
      <p>{t("joinIntro")}</p>
      <form action={acceptInvite}>
        <input type="hidden" name="token" value={token} />
        <Button type="submit">{t("join", { group: decision.groupName })}</Button>
      </form>
    </main>
  );
}
