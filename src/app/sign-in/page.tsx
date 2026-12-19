import type { Metadata } from "next";
import { getTranslations } from "next-intl/server";
import { redirect } from "next/navigation";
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
    <main className="flex flex-1 flex-col gap-4 pt-12 pb-24">
      <h1 className="text-3xl font-semibold tracking-tight">{t("title")}</h1>
      <p className="text-muted-foreground">{t("intro")}</p>
      <SignInForm next={next} />
    </main>
  );
}
