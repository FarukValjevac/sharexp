import { KeyRound, LinkIcon } from "lucide-react";
import type { Metadata } from "next";
import { getTranslations } from "next-intl/server";
import Link from "next/link";
import { FocusCard } from "@/components/focus-card";
import { Button } from "@/components/ui/button";
import { verifySignIn } from "@/lib/auth/actions";
import { isTokenShaped } from "@/lib/auth/tokens";
import { pageTitle } from "@/lib/site";

const REASONS = ["used", "expired", "unknown"] as const;
type Reason = (typeof REASONS)[number];
const isReason = (value: unknown): value is Reason => REASONS.includes(value as Reason);

export async function generateMetadata(): Promise<Metadata> {
  // The token is in the URL; never send it on to other sites.
  return { title: pageTitle((await getTranslations("Verify"))("title")), referrer: "no-referrer" };
}

/**
 * Opened from the mail. Signing in needs a POST from the button, so mail scanners that prefetch the
 * link do not use the single-use token up.
 */
export default async function VerifyPage({
  searchParams,
}: {
  searchParams: Promise<{ token?: string | string[]; error?: string | string[] }>;
}) {
  const { token, error } = await searchParams;
  const t = await getTranslations("Verify");
  const validToken = isTokenShaped(token) ? token : null;
  const reason = isReason(error) ? error : "unknown";

  if (!validToken || isReason(error)) {
    return (
      <FocusCard icon={LinkIcon} tone="warning">
        <h1 className="text-title">{t("invalidTitle")}</h1>
        <p className="text-muted-foreground">{t(`reason.${reason}`)}</p>
        <Button asChild variant="outline">
          <Link href="/sign-in">{t("requestNew")}</Link>
        </Button>
      </FocusCard>
    );
  }

  return (
    <FocusCard icon={KeyRound}>
      <h1 className="text-title">{t("title")}</h1>
      <p className="text-muted-foreground">{t("intro")}</p>
      <form action={verifySignIn}>
        <input type="hidden" name="token" value={validToken} />
        <Button type="submit" size="lg">
          {t("submit")}
        </Button>
      </form>
    </FocusCard>
  );
}
