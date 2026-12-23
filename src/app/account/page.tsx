import { Download, LogOut, Trash2 } from "lucide-react";
import type { LucideIcon } from "lucide-react";
import type { Metadata } from "next";
import { getTranslations } from "next-intl/server";
import Link from "next/link";
import type { ReactNode } from "react";
import { UserAvatar } from "@/components/user-avatar";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { signOutEverywhere } from "@/lib/auth/actions";
import { requireUser } from "@/lib/auth/session";
import { pageTitle } from "@/lib/site";
import { cn } from "@/lib/utils";

export async function generateMetadata(): Promise<Metadata> {
  return { title: pageTitle((await getTranslations("Account"))("title")) };
}

/** The signed-in user's account: which address it is, taking the data along, signing out everywhere and deleting it. */
export default async function AccountPage() {
  const user = await requireUser("/account");
  const t = await getTranslations("Account");
  return (
    <main className="flex flex-1 flex-col gap-8 pt-12 pb-24">
      <div className="flex items-center gap-4">
        <UserAvatar userId={user.id} label={user.email} size="lg" className="size-14!" />
        <div className="flex min-w-0 flex-col gap-1">
          <h1 className="text-title">{t("title")}</h1>
          <p className="text-muted-foreground">
            {t("email")} <span className="text-foreground font-bold break-all">{user.email}</span>
          </p>
        </div>
      </div>
      <div className="grid gap-6 md:grid-cols-2">
        <Section id="export" icon={Download} heading={t("export.heading")} body={t("export.body")}>
          <Button asChild variant="outline">
            {/* A plain link: the route handler answers with a download, not a page. */}
            <a href="/account/export" download>
              {t("export.button")}
            </a>
          </Button>
        </Section>
        <Section
          id="sign-out-everywhere"
          icon={LogOut}
          heading={t("signOutEverywhere.heading")}
          body={t("signOutEverywhere.body")}
        >
          <form action={signOutEverywhere}>
            <Button type="submit" variant="outline">
              {t("signOutEverywhere.button")}
            </Button>
          </form>
        </Section>
        <Section
          id="delete"
          icon={Trash2}
          danger
          heading={t("delete.heading")}
          body={t("delete.body")}
        >
          <Button asChild variant="outline">
            <Link href="/account/delete">{t("delete.button")}</Link>
          </Button>
        </Section>
      </div>
    </main>
  );
}

function Section({
  id,
  icon: Icon,
  heading,
  body,
  danger,
  children,
}: {
  id: string;
  icon: LucideIcon;
  heading: string;
  body: string;
  danger?: boolean;
  children: ReactNode;
}) {
  return (
    <Card className="shadow-hard rounded-lg px-6">
      <section aria-labelledby={id} className="flex h-full flex-col items-start gap-3">
        <span
          className={cn(
            "border-ink grid size-10 place-items-center rounded-md border-2",
            danger
              ? "bg-negative-soft text-negative-foreground"
              : "bg-highlight text-highlight-foreground",
          )}
        >
          <Icon aria-hidden className="size-5" />
        </span>
        <h2 id={id} className="text-heading">
          {heading}
        </h2>
        <p className="text-muted-foreground">{body}</p>
        <div className="mt-auto pt-2">{children}</div>
      </section>
    </Card>
  );
}
