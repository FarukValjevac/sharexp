"use client";

import { useLocale, useTranslations } from "next-intl";
import { useTransition } from "react";
import { Button } from "@/components/ui/button";
import { setLocale } from "@/i18n/actions";

/** Switches between English and German; the label names the language you switch to. */
export function LanguageSwitcher() {
  const t = useTranslations("LanguageSwitcher");
  const locale = useLocale();
  const [pending, startTransition] = useTransition();
  const next = locale === "de" ? "en" : "de";

  return (
    <Button
      type="button"
      variant="outline"
      aria-label={t("label")}
      disabled={pending}
      onClick={() => startTransition(() => setLocale(next))}
    >
      <span lang={next}>{t("otherLanguage")}</span>
    </Button>
  );
}
