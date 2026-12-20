import type { LucideIcon } from "lucide-react";
import type { ReactNode } from "react";
import { Card } from "@/components/ui/card";
import { cn } from "@/lib/utils";

type Tone = "highlight" | "positive" | "negative" | "warning";

// Whole class names, so Tailwind finds them.
const TONE_CLASS: Record<Tone, string> = {
  highlight: "bg-highlight text-highlight-foreground",
  positive: "bg-positive-soft text-positive-foreground",
  negative: "bg-negative-soft text-negative-foreground",
  warning: "bg-warning-soft text-warning-foreground",
};

type Props = {
  icon: LucideIcon;
  tone?: Tone;
  children: ReactNode;
  className?: string;
};

/**
 * The page's `main` for a single step (sign in, confirm, join, not found): one centred card with an
 * icon badge above its content.
 */
export function FocusCard({ icon: Icon, tone = "highlight", children, className }: Props) {
  return (
    <main className="flex flex-1 flex-col items-center pt-12 pb-24">
      <Card
        className={cn(
          "shadow-hard w-full max-w-lg items-start gap-4 rounded-lg px-6 py-8 sm:px-8",
          className,
        )}
      >
        <span
          className={cn(
            "border-ink grid size-12 place-items-center rounded-md border-2",
            TONE_CLASS[tone],
          )}
        >
          <Icon aria-hidden className="size-6" />
        </span>
        {children}
      </Card>
    </main>
  );
}
