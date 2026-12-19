import type { Metadata } from "next";
import { getLocale, getTranslations } from "next-intl/server";
import { requireUser } from "@/lib/auth/session";
import { currencyOptions, DEFAULT_CURRENCY } from "@/lib/currencies";
import { pageTitle } from "@/lib/site";
import { NewGroupForm } from "./new-group-form";

export async function generateMetadata(): Promise<Metadata> {
  return { title: pageTitle((await getTranslations("NewGroup"))("title")) };
}

export default async function NewGroupPage() {
  await requireUser("/groups/new");
  const [t, locale] = await Promise.all([getTranslations("NewGroup"), getLocale()]);
  return (
    <main className="flex flex-1 flex-col gap-4 pt-12 pb-24">
      <h1 className="text-3xl font-semibold tracking-tight">{t("title")}</h1>
      <NewGroupForm currencies={currencyOptions(locale)} defaultCurrency={DEFAULT_CURRENCY} />
    </main>
  );
}
