import type { Metadata } from "next";
import { getTranslations } from "next-intl/server";
import type { ReactNode } from "react";
import { pageTitle } from "@/lib/site";

export async function generateMetadata(): Promise<Metadata> {
  return { title: pageTitle((await getTranslations("Privacy"))("title")) };
}

const STORED = [
  "email",
  "groups",
  "expenses",
  "payments",
  "activity",
  "sessions",
  "tokens",
  "requests",
  "rates",
  "preferences",
] as const;
const RETENTION = ["groups", "sessions", "tokens", "requests", "rates"] as const;

/** What is stored, why and for how long; open to everyone, signed in or not. */
export default async function PrivacyPage() {
  const t = await getTranslations("Privacy");
  return (
    <main className="flex flex-1 flex-col gap-8 pt-12 pb-24">
      <div className="flex flex-col gap-4">
        <h1 className="text-3xl font-semibold tracking-tight">{t("title")}</h1>
        <p>{t("intro")}</p>
      </div>
      <Section id="stored" heading={t("stored.heading")}>
        <ul className="flex list-disc flex-col gap-2 pl-6">
          {STORED.map((key) => (
            <li key={key}>{t(`stored.${key}`)}</li>
          ))}
        </ul>
      </Section>
      <Section id="why" heading={t("why.heading")}>
        <p>{t("why.body")}</p>
      </Section>
      <Section id="retention" heading={t("retention.heading")}>
        <ul className="flex list-disc flex-col gap-2 pl-6">
          {RETENTION.map((key) => (
            <li key={key}>{t(`retention.${key}`)}</li>
          ))}
        </ul>
      </Section>
      <Section id="export" heading={t("export.heading")}>
        <p>{t("export.account")}</p>
        <p>{t("export.csv")}</p>
      </Section>
      <Section id="delete" heading={t("delete.heading")}>
        <p>{t("delete.how")}</p>
        <p>{t("delete.what")}</p>
        <p>{t("delete.final")}</p>
      </Section>
      <Section id="mail" heading={t("mail.heading")}>
        <p>{t("mail.body")}</p>
      </Section>
      <Section id="rates" heading={t("rates.heading")}>
        <p>{t("rates.body")}</p>
      </Section>
    </main>
  );
}

function Section({ id, heading, children }: { id: string; heading: string; children: ReactNode }) {
  return (
    <section aria-labelledby={id} className="flex flex-col gap-3">
      <h2 id={id} className="text-xl font-semibold">
        {heading}
      </h2>
      {children}
    </section>
  );
}
