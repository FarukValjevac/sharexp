"use client";

import { ErrorPanel } from "@/components/error-panel";

export default function AppError({
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  return <ErrorPanel retry={reset} />;
}
