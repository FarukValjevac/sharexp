import { Mail } from "lucide-react";
import type { Metadata } from "next";
import { getTranslations } from "next-intl/server";
import Link from "next/link";
import { redirect } from "next/navigation";
import { FocusCard } from "@/components/focus-card";
import { safeNextPath } from "@/lib/auth/safe-next";
import { getCurrentUser } from "@/lib/auth/session";
import { pageTitle } from "@/lib/site";
import { SignInForm } from "./sign-in-form";

export async function generateMetadata(): Promise<Metadata> {
  // `next` can carry an invite link (`/invite/<token>`); never send it on to other sites.
  return { title: pageTitle((await getTranslations("SignIn"))("title")), referrer: "no-referrer" };
}

export default async function SignInPage({
  searchParams,
}: {
  searchParams: Promise<{ next?: string | string[] }>;
}) {
  const next = safeNextPath((await searchParams).next);
  if (await getCurrentUser()) redirect(next ?? "/");
  const t = await getTranslations("SignIn");
  return (
    <FocusCard icon={Mail}>
      <h1 className="text-title">{t("title")}</h1>
      <p className="text-muted-foreground">{t("intro")}</p>
      <SignInForm next={next} />
      <p className="text-muted-foreground text-sm">
        <Link
          href="/privacy"
          className="hover:text-foreground focus-visible:ring-ring/50 rounded-sm underline underline-offset-4 outline-none focus-visible:ring-[3px]"
        >
          {t("privacyLink")}
        </Link>
      </p>
    </FocusCard>
  );
}
