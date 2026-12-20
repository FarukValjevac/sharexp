import { SearchX } from "lucide-react";
import type { Metadata } from "next";
import { getTranslations } from "next-intl/server";
import Link from "next/link";
import { FocusCard } from "@/components/focus-card";
import { Button } from "@/components/ui/button";
import { pageTitle } from "@/lib/site";

export async function generateMetadata(): Promise<Metadata> {
  return { title: pageTitle((await getTranslations("NotFound"))("title")) };
}

/** 404 page. Also shown for groups the visitor is not a member of, so it does not say which. */
export default async function NotFound() {
  const t = await getTranslations("NotFound");
  return (
    <FocusCard icon={SearchX} tone="warning">
      <h1 className="text-title">{t("title")}</h1>
      <p className="text-muted-foreground">{t("body")}</p>
      <Button asChild variant="outline">
        <Link href="/">{t("home")}</Link>
      </Button>
    </FocusCard>
  );
}
