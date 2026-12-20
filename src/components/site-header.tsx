import Link from "next/link";
import { AccountMenu } from "@/components/account-menu";
import { LanguageSwitcher } from "@/components/language-switcher";
import { ThemeToggle } from "@/components/theme-toggle";
import { getCurrentUser } from "@/lib/auth/session";
import { APP_NAME } from "@/lib/site";

/** The violet band on top of every page: logo and app name, then the account menu or, signed out, language and theme. */
export async function SiteHeader() {
  const user = await getCurrentUser();
  return (
    <header className="bg-band text-band-foreground">
      <div className="max-w-shell px-gutter phone:px-gutter-sm mx-auto flex w-full items-center justify-between gap-3 py-3.5">
        <Link
          href="/"
          className="focus-visible:ring-highlight flex items-center gap-2.5 rounded-md text-xl font-extrabold tracking-tight outline-none focus-visible:ring-[3px]"
        >
          <span
            aria-hidden
            className="bg-highlight text-highlight-foreground grid size-8 place-items-center rounded-[9px] text-sm font-extrabold"
          >
            sx
          </span>
          {APP_NAME}
        </Link>
        {user ? (
          <AccountMenu userId={user.id} email={user.email} />
        ) : (
          <div className="text-foreground flex items-center gap-2">
            <LanguageSwitcher />
            <ThemeToggle />
          </div>
        )}
      </div>
    </header>
  );
}
