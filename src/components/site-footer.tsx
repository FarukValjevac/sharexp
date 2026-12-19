import { getTranslations } from "next-intl/server";
import Link from "next/link";

export async function SiteFooter() {
  const t = await getTranslations("Footer");
  return (
    <footer className="text-muted-foreground flex flex-wrap items-center justify-end gap-4 border-t py-6 text-sm">
      <Link
        href="/privacy"
        className="hover:text-foreground focus-visible:ring-ring/50 rounded-sm underline underline-offset-4 outline-none focus-visible:ring-[3px]"
      >
        {t("privacy")}
      </Link>
    </footer>
  );
}
