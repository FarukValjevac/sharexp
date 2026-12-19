import { getTranslations } from "next-intl/server";
import { LanguageSwitcher } from "@/components/language-switcher";
import { ThemeToggle } from "@/components/theme-toggle";
import { APP_NAME } from "@/lib/site";

export default async function HomePage() {
  const t = await getTranslations("Home");
  return (
    <div className="mx-auto flex min-h-dvh max-w-2xl flex-col px-6">
      <header className="flex items-center justify-end gap-2 py-4">
        <LanguageSwitcher />
        <ThemeToggle />
      </header>
      <main className="flex flex-1 flex-col justify-center gap-3 pb-24">
        <h1 className="text-4xl font-semibold tracking-tight">{APP_NAME}</h1>
        <p className="text-lg">{t("tagline")}</p>
        <p className="text-muted-foreground">{t("comingSoon")}</p>
      </main>
    </div>
  );
}
