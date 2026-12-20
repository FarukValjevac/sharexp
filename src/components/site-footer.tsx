import { getTranslations } from "next-intl/server";
import Link from "next/link";
import { APP_NAME } from "@/lib/site";

export async function SiteFooter() {
  const [t, shell] = await Promise.all([getTranslations("Footer"), getTranslations("Shell")]);
  return (
    <footer className="text-muted-foreground border-border border-t text-sm">
      <div className="max-w-shell px-gutter phone:px-gutter-sm mx-auto flex w-full flex-wrap items-center justify-between gap-x-6 gap-y-1 py-5">
        <p>
          {APP_NAME} · {shell("tagline")}
        </p>
        <Link
          href="/privacy"
          className="hover:text-foreground focus-visible:ring-ring/50 rounded-sm underline underline-offset-4 outline-none focus-visible:ring-[3px]"
        >
          {t("privacy")}
        </Link>
      </div>
    </footer>
  );
}
