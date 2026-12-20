import { type AmountTone, amountTone, formatSignedMoney } from "@/lib/amount";
import { cn } from "@/lib/utils";

const TONE_CLASS: Record<AmountTone, string> = {
  positive: "text-positive-foreground",
  negative: "text-negative-foreground",
  neutral: "text-muted-foreground",
};

const PILL_CLASS: Record<AmountTone, string> = {
  positive: "bg-positive-soft border-current",
  negative: "bg-negative-soft border-current",
  neutral: "bg-muted border-transparent",
};

type Props = {
  amountMinor: number;
  currency: string;
  locale: string;
  /**
   * A word that says what the amount means ("is owed", "owes"). Shown under the amount, or only to
   * screen readers with `wordHidden`. The sign already shows the direction; the colour only adds to it.
   */
  word?: string;
  wordHidden?: boolean;
  pill?: boolean;
  className?: string;
};

/** A signed amount in tabular figures, coloured by its direction, never by colour alone. */
export function Amount({
  amountMinor,
  currency,
  locale,
  word,
  wordHidden,
  pill,
  className,
}: Props) {
  const tone = amountTone(amountMinor);
  return (
    <span className={cn("inline-flex flex-col items-end text-right", TONE_CLASS[tone], className)}>
      <span
        className={cn(
          "font-bold whitespace-nowrap tabular-nums",
          pill && "rounded-sm border-[1.5px] px-2.5 py-0.5",
          pill && PILL_CLASS[tone],
        )}
      >
        {formatSignedMoney(amountMinor, currency, locale)}
      </span>
      {word && <span className={wordHidden ? "sr-only" : "text-xs font-semibold"}>{word}</span>}
    </span>
  );
}
