"use client";

import { ErrorPanel } from "@/components/error-panel";

export default function GroupError({
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  return <ErrorPanel retry={reset} />;
}
