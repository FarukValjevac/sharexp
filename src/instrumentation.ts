/** Next.js calls this once when a server starts, before it answers requests. */
export async function register(): Promise<void> {
  if (process.env.NEXT_RUNTIME === "nodejs") {
    const { requireProxySetting } = await import("@/lib/auth/client-ip");
    try {
      requireProxySetting(process.env);
    } catch (error) {
      // Next.js only logs an error thrown here and answers every request with 500, so exit instead.
      console.error(error instanceof Error ? error.message : error);
      process.exit(1);
    }
  }
}
