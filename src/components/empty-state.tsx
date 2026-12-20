import type { LucideIcon } from "lucide-react";
import type { ReactNode } from "react";
import { cn } from "@/lib/utils";

type Props = {
  title: string;
  /** One or two sentences on what shows here once there is something, or what to do first. */
  body?: string;
  icon?: LucideIcon;
  /** A link or button that starts the first entry. */
  action?: ReactNode;
  className?: string;
};

/** What an empty list shows instead: an icon, a short title, a hint and the first step. */
export function EmptyState({ title, body, icon: Icon, action, className }: Props) {
  return (
    <div
      className={cn(
        "border-border flex w-full flex-col items-center gap-2 rounded-lg border-2 border-dashed px-6 py-8 text-center",
        className,
      )}
    >
      {Icon && (
        <span className="bg-highlight text-highlight-foreground border-ink mb-1 grid size-11 place-items-center rounded-md border-2">
          <Icon aria-hidden className="size-5" />
        </span>
      )}
      <p className="font-bold">{title}</p>
      {body && <p className="text-muted-foreground max-w-prose text-sm">{body}</p>}
      {action && <div className="mt-2">{action}</div>}
    </div>
  );
}
