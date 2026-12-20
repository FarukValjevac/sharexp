import { ArrowLeft } from "lucide-react";
import Link from "next/link";
import type { ReactNode } from "react";
import { cn } from "@/lib/utils";

/** Native inputs and selects in the group pages: the look of the shared `Input`, form fields stay native. */
export const fieldClass =
  "border-input bg-card focus-visible:border-ring focus-visible:ring-ring/50 aria-invalid:border-destructive h-10 w-full min-w-0 rounded-md border-2 px-3 text-base outline-none focus-visible:ring-[3px]";
export const labelClass = "text-sm font-bold";
export const errorClass = "text-destructive min-h-5 text-sm font-semibold";

/** A quiet link back to where the page was opened from. */
export function BackLink({ href, children }: { href: string; children: ReactNode }) {
  return (
    <Link
      href={href}
      className="text-muted-foreground hover:text-foreground focus-visible:ring-ring/50 inline-flex items-center gap-1 rounded-sm text-sm font-semibold underline-offset-4 outline-none hover:underline focus-visible:ring-[3px]"
    >
      <ArrowLeft aria-hidden className="size-4" />
      {children}
    </Link>
  );
}

/** The page's title with the group (or other context) under it. */
export function PageHeading({ title, subtitle }: { title: ReactNode; subtitle?: ReactNode }) {
  return (
    <div className="flex min-w-0 flex-col gap-1">
      <h1 className="text-3xl font-extrabold tracking-tight break-words">{title}</h1>
      {subtitle && <p className="text-muted-foreground font-semibold break-words">{subtitle}</p>}
    </div>
  );
}

/** A titled card section; the heading names the section for screen readers. */
export function SectionCard({
  id,
  anchor,
  title,
  action,
  children,
  className,
}: {
  /** The heading's id. */
  id: string;
  /** The section's own id, for links to it. */
  anchor?: string;
  title: ReactNode;
  /** A link or button beside the heading. */
  action?: ReactNode;
  children: ReactNode;
  className?: string;
}) {
  return (
    <section
      id={anchor}
      aria-labelledby={id}
      className={cn(
        "bg-card text-card-foreground flex w-full min-w-0 flex-col gap-3 rounded-xl border-2 p-4 shadow-sm sm:p-5",
        className,
      )}
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 id={id} className="text-xl font-extrabold">
          {title}
        </h2>
        {action && <div className="flex flex-wrap gap-2">{action}</div>}
      </div>
      {children}
    </section>
  );
}

/**
 * A confirm step before something that cannot be undone: what happens, one button that does it and a
 * way back. A plain page, so it works without JavaScript.
 */
export function ConfirmPanel({
  title,
  subtitle,
  children,
  action,
  back,
}: {
  title: ReactNode;
  subtitle?: ReactNode;
  /** What happens. */
  children: ReactNode;
  /** The form with the one button; absent when the step is refused. */
  action?: ReactNode;
  back: ReactNode;
}) {
  return (
    <main className="flex flex-1 flex-col items-center pt-10 pb-24">
      <div className="bg-card text-card-foreground flex w-full max-w-lg min-w-0 flex-col gap-4 rounded-xl border-2 p-5 shadow-sm sm:p-6">
        <PageHeading title={title} subtitle={subtitle} />
        <div className="flex flex-col gap-2 break-words">{children}</div>
        <div className="flex flex-wrap items-center gap-3">
          {action}
          {back}
        </div>
      </div>
    </main>
  );
}
