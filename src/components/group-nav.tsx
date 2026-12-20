"use client";

import { ArrowLeftRight, History, House, ReceiptText, type LucideIcon } from "lucide-react";
import { useTranslations } from "next-intl";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { activeGroupNavItem, type GroupNavKey, groupNavItems } from "@/lib/groups/nav";
import { cn } from "@/lib/utils";

const ICONS: Record<GroupNavKey, LucideIcon> = {
  overview: House,
  expenses: ReceiptText,
  activity: History,
  settle: ArrowLeftRight,
};

/**
 * A group's navigation: pills on the violet band under the header, a bar fixed to the bottom on
 * phones. The current section carries `aria-current="page"`.
 */
export function GroupNav({ groupId }: { groupId: string }) {
  const t = useTranslations("Shell");
  const active = activeGroupNavItem(usePathname(), groupId);
  return (
    <nav
      aria-label={t("groupNav")}
      data-bottom-bar
      className="bg-band text-band-muted phone:fixed phone:inset-x-0 phone:bottom-0 phone:z-40 phone:pb-[env(safe-area-inset-bottom)] phone:shadow-none phone:[clip-path:none] [clip-path:inset(0_-100vmax)] shadow-[0_0_0_100vmax_var(--band)]"
    >
      <ul className="phone:gap-1 phone:px-1 phone:py-1.5 flex gap-2 pt-1 pb-3">
        {groupNavItems(groupId).map(({ key, href }) => {
          const Icon = ICONS[key];
          const current = key === active;
          return (
            <li key={key} className="phone:flex-1">
              <Link
                href={href}
                aria-current={current ? "page" : undefined}
                className={cn(
                  "focus-visible:ring-highlight flex items-center gap-2 rounded-[10px] px-3.5 py-2.5 text-sm font-semibold outline-none hover:underline focus-visible:ring-[3px]",
                  "phone:flex-col phone:gap-0.5 phone:px-0 phone:py-1.5 phone:text-[0.6875rem]",
                  current ? "bg-highlight text-highlight-foreground" : "text-band-muted",
                )}
              >
                <Icon aria-hidden className="phone:block hidden size-5 shrink-0" />
                {t(`nav.${key}`)}
              </Link>
            </li>
          );
        })}
      </ul>
    </nav>
  );
}
