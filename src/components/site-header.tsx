import { getTranslations } from "next-intl/server";
import Link from "next/link";
import { LanguageSwitcher } from "@/components/language-switcher";
import { ThemeToggle } from "@/components/theme-toggle";
import { Button } from "@/components/ui/button";
import { signOut } from "@/lib/auth/actions";
import { getCurrentUser } from "@/lib/auth/session";

export async function SiteHeader() {
  const [t, user] = await Promise.all([getTranslations("Header"), getCurrentUser()]);
  return (
    <header className="flex flex-wrap items-center justify-end gap-2 py-4">
      <LanguageSwitcher />
      <ThemeToggle />
      {user && (
        <form action={signOut} className="flex items-center gap-2">
          <span className="text-muted-foreground text-sm">
            {t("signedInAs")} <span className="text-foreground">{user.email}</span>
          </span>
          <Button asChild variant="ghost">
            <Link href="/account">{t("account")}</Link>
          </Button>
          <Button type="submit" variant="outline">
            {t("signOut")}
          </Button>
        </form>
      )}
    </header>
  );
}
