import type { Metadata } from "next";
import { getTranslations } from "next-intl/server";
import Link from "next/link";
import { Button } from "@/components/ui/button";
import { pageTitle } from "@/lib/site";

export async function generateMetadata(): Promise<Metadata> {
  return { title: pageTitle((await getTranslations("NotFound"))("title")) };
}

/** 404 page. Also shown for groups the visitor is not a member of, so it does not say which. */
export default async function NotFound() {
  const t = await getTranslations("NotFound");
  return (
    <main className="flex flex-1 flex-col items-start gap-4 pt-12 pb-24">
      <h1 className="text-3xl font-semibold tracking-tight">{t("title")}</h1>
      <p>{t("body")}</p>
      <Button asChild variant="outline">
        <Link href="/">{t("home")}</Link>
      </Button>
    </main>
  );
}
