import type { Metadata } from "next";
import { getTranslations } from "next-intl/server";
import Link from "next/link";
import { Button } from "@/components/ui/button";
import { requireUser } from "@/lib/auth/session";
import { pageTitle } from "@/lib/site";

export async function generateMetadata(): Promise<Metadata> {
  return { title: pageTitle((await getTranslations("Account"))("title")) };
}

/** The signed-in user's account: which address it is, taking the data along and deleting it. */
export default async function AccountPage() {
  const user = await requireUser("/account");
  const t = await getTranslations("Account");
  return (
    <main className="flex flex-1 flex-col items-start gap-8 pt-12 pb-24">
      <div className="flex flex-col gap-2">
        <h1 className="text-3xl font-semibold tracking-tight">{t("title")}</h1>
        <p>
          {t("email")} <span className="font-medium break-all">{user.email}</span>
        </p>
      </div>
      <section aria-labelledby="export" className="flex flex-col items-start gap-3">
        <h2 id="export" className="text-xl font-semibold">
          {t("export.heading")}
        </h2>
        <p>{t("export.body")}</p>
        <Button asChild variant="outline">
          {/* A plain link: the route handler answers with a download, not a page. */}
          <a href="/account/export" download>
            {t("export.button")}
          </a>
        </Button>
      </section>
      <section aria-labelledby="delete" className="flex flex-col items-start gap-3">
        <h2 id="delete" className="text-xl font-semibold">
          {t("delete.heading")}
        </h2>
        <p>{t("delete.body")}</p>
        <Button asChild variant="outline">
          <Link href="/account/delete">{t("delete.button")}</Link>
        </Button>
      </section>
    </main>
  );
}
