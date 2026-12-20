"use client";

import { TriangleAlert } from "lucide-react";
import { useTranslations } from "next-intl";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { startTransition } from "react";
import { Button } from "@/components/ui/button";

/** What `error.tsx` shows: a plain explanation, "Try again" and a way back. No error details leak. */
export function ErrorPanel({ retry }: { retry: () => void }) {
  const t = useTranslations("Shell.error");
  const router = useRouter();
  // A server component error only goes away when its data is fetched again, so refresh before
  // rendering the segment anew.
  const tryAgain = () =>
    startTransition(() => {
      router.refresh();
      retry();
    });
  return (
    <main className="flex flex-1 flex-col items-start gap-4 pt-12 pb-24">
      <span className="bg-warning-soft text-warning-foreground border-ink grid size-12 place-items-center rounded-md border-2">
        <TriangleAlert aria-hidden className="size-6" />
      </span>
      <h1 className="text-title">{t("title")}</h1>
      <p className="text-muted-foreground max-w-prose">{t("body")}</p>
      <div className="flex flex-wrap gap-3">
        <Button type="button" onClick={tryAgain}>
          {t("retry")}
        </Button>
        <Button asChild variant="outline">
          <Link href="/">{t("home")}</Link>
        </Button>
      </div>
    </main>
  );
}
