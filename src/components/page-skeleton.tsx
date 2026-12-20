import { getTranslations } from "next-intl/server";
import { Skeleton } from "@/components/ui/skeleton";

/** Placeholder while a page loads: a title and a few cards, announced as "Loading…". */
export async function PageSkeleton({ cards = 2 }: { cards?: number }) {
  const t = await getTranslations("Shell");
  return (
    <div role="status" className="flex flex-1 flex-col gap-6 pt-12 pb-24">
      <span className="sr-only">{t("loading")}</span>
      <Skeleton aria-hidden className="h-10 w-2/3 max-w-md" />
      <Skeleton aria-hidden className="h-5 w-1/2 max-w-sm" />
      <div aria-hidden className="grid gap-6 md:grid-cols-2">
        {Array.from({ length: cards }, (_, i) => (
          <Skeleton key={i} className="h-40 rounded-lg" />
        ))}
      </div>
    </div>
  );
}
