"use client";

import { useFormStatus } from "react-dom";
import { Button } from "@/components/ui/button";

/** The confirm page's submit button, disabled while the form is being sent so it posts only once. */
export function ConfirmButton({ label }: { label: string }) {
  const { pending } = useFormStatus();
  return (
    <Button type="submit" disabled={pending} aria-disabled={pending}>
      {label}
    </Button>
  );
}
