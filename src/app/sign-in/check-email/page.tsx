import type { Metadata } from "next";
import { getTranslations } from "next-intl/server";
import { pageTitle } from "@/lib/site";

export async function generateMetadata(): Promise<Metadata> {
  return { title: pageTitle((await getTranslations("CheckEmail"))("title")) };
}

export default async function CheckEmailPage() {
  const t = await getTranslations("CheckEmail");
  return (
    <main className="flex flex-1 flex-col gap-4 pt-12 pb-24">
      <h1 className="text-3xl font-semibold tracking-tight">{t("title")}</h1>
      <p>{t("body")}</p>
      <p className="text-muted-foreground">{t("hint")}</p>
    </main>
  );
}
