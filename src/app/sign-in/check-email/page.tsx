import { MailCheck } from "lucide-react";
import type { Metadata } from "next";
import { connection } from "next/server";
import { getTranslations } from "next-intl/server";
import { FocusCard } from "@/components/focus-card";
import { localMailCatcherUrl } from "@/lib/mail-config";
import { pageTitle } from "@/lib/site";

export async function generateMetadata(): Promise<Metadata> {
  return { title: pageTitle((await getTranslations("CheckEmail"))("title")) };
}

export default async function CheckEmailPage() {
  // Read the mail settings at request time, not at build time.
  await connection();
  const t = await getTranslations("CheckEmail");
  const catcherUrl = localMailCatcherUrl();
  return (
    <FocusCard icon={MailCheck} tone="positive">
      <h1 className="text-title">{t("title")}</h1>
      <p className="font-semibold">{t("body")}</p>
      <p className="text-muted-foreground">{t("hint")}</p>
      {catcherUrl && (
        <p className="bg-muted text-muted-foreground w-full rounded-md p-3 text-sm">
          {t.rich("localMail", {
            url: catcherUrl,
            link: (chunks) => (
              <a
                href={catcherUrl}
                className="hover:text-foreground focus-visible:ring-ring/50 rounded-sm font-semibold underline underline-offset-4 outline-none focus-visible:ring-[3px]"
              >
                {chunks}
              </a>
            ),
          })}
        </p>
      )}
    </FocusCard>
  );
}
