"use client";

import { ChevronDown, UserRound } from "lucide-react";
import { useTranslations } from "next-intl";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useId, useRef, useState } from "react";
import { LanguageSwitcher } from "@/components/language-switcher";
import { ThemeToggle } from "@/components/theme-toggle";
import { Button } from "@/components/ui/button";
import { UserAvatar } from "@/components/user-avatar";
import { signOut } from "@/lib/auth/actions";

type Props = { userId: string; email: string };

/**
 * The signed-in user's menu in the header: a disclosure button (the email) that opens a panel with the
 * account link, language, theme and sign out. Plain links and buttons inside, so Tab, Enter and Space
 * work as usual; Escape and a click outside close it.
 */
export function AccountMenu({ userId, email }: Props) {
  const t = useTranslations("Header");
  const shell = useTranslations("Shell");
  const [open, setOpen] = useState(false);
  const panelId = useId();
  const root = useRef<HTMLDivElement>(null);
  const trigger = useRef<HTMLButtonElement>(null);
  const pathname = usePathname();
  const [openedOn, setOpenedOn] = useState(pathname);

  // A navigation closes the menu (state adjusted during render, as React recommends over an effect).
  if (openedOn !== pathname) {
    setOpenedOn(pathname);
    setOpen(false);
  }

  useEffect(() => {
    if (!open) return;
    const onPointer = (event: PointerEvent) => {
      if (!root.current?.contains(event.target as Node)) setOpen(false);
    };
    const onKey = (event: KeyboardEvent) => {
      if (event.key !== "Escape") return;
      setOpen(false);
      trigger.current?.focus();
    };
    const onFocus = (event: FocusEvent) => {
      if (!root.current?.contains(event.target as Node)) setOpen(false);
    };
    document.addEventListener("pointerdown", onPointer);
    document.addEventListener("keydown", onKey);
    document.addEventListener("focusin", onFocus);
    return () => {
      document.removeEventListener("pointerdown", onPointer);
      document.removeEventListener("keydown", onKey);
      document.removeEventListener("focusin", onFocus);
    };
  }, [open]);

  return (
    <div ref={root} className="relative">
      <button
        ref={trigger}
        type="button"
        aria-expanded={open}
        aria-controls={panelId}
        onClick={() => setOpen((value) => !value)}
        className="border-band-foreground/40 bg-band-foreground/10 hover:bg-band-foreground/20 focus-visible:ring-highlight phone:pr-1 flex max-w-[16rem] items-center gap-2 rounded-full border py-1 pr-3 pl-1 text-sm outline-none focus-visible:ring-[3px]"
      >
        <UserAvatar userId={userId} label={email} size="sm" className="rounded-full" />
        <span className="sr-only">{shell("accountMenu")}: </span>
        <span className="phone:sr-only truncate">{email}</span>
        <ChevronDown aria-hidden className="phone:hidden size-4 shrink-0" />
      </button>
      <div
        id={panelId}
        hidden={!open}
        className="bg-popover text-popover-foreground border-ink absolute top-full right-0 z-50 mt-2 w-64 max-w-[calc(100vw-2rem)] rounded-lg border-2 p-3 shadow-sm"
      >
        <ul className="flex flex-col gap-2">
          <li>
            <Button asChild variant="ghost" className="w-full justify-start">
              <Link href="/account">
                <UserRound aria-hidden />
                {t("account")}
              </Link>
            </Button>
          </li>
          <li className="flex flex-wrap gap-2">
            <LanguageSwitcher />
            <ThemeToggle />
          </li>
          <li>
            <form action={signOut}>
              <Button type="submit" variant="outline" className="w-full">
                {t("signOut")}
              </Button>
            </form>
          </li>
        </ul>
      </div>
    </div>
  );
}
