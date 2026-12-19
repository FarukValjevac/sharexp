"use client";

import { Check, Copy } from "lucide-react";
import { useTranslations } from "next-intl";
import { useEffect, useState } from "react";
import { Button } from "@/components/ui/button";

type Status = "idle" | "copied" | "failed";

/**
 * Copies `text` to the clipboard. The result ("Copied" or a hint to copy by hand) is announced
 * through a status region next to the button.
 */
export function CopyButton({ text, label }: { text: string; label: string }) {
  const t = useTranslations("CopyButton");
  const [status, setStatus] = useState<Status>("idle");

  useEffect(() => {
    if (status !== "copied") return;
    const timer = setTimeout(() => setStatus("idle"), 4000);
    return () => clearTimeout(timer);
  }, [status]);

  async function copy() {
    try {
      await navigator.clipboard.writeText(text);
      setStatus("copied");
    } catch {
      setStatus("failed");
    }
  }

  return (
    <div className="flex flex-wrap items-center gap-2">
      <Button type="button" variant="outline" onClick={copy}>
        {status === "copied" ? <Check aria-hidden /> : <Copy aria-hidden />}
        {label}
      </Button>
      <p role="status" className="text-muted-foreground min-h-5 text-sm">
        {status === "copied" && t("copied")}
        {status === "failed" && t("failed")}
      </p>
    </div>
  );
}
