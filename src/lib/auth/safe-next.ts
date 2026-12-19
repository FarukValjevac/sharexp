const MAX_NEXT_LENGTH = 2048;
const PROBE_ORIGIN = "http://sharexp.invalid";

/**
 * The path to return to after sign-in, or null when the value is not a same-site relative path.
 * Rejects absolute URLs, protocol-relative `//host`, backslashes (`/\host` is `//host` to browsers)
 * and control characters (browsers drop tabs and newlines, which turns `/\t/host` into `//host`).
 */
export function safeNextPath(value: unknown): string | null {
  if (typeof value !== "string" || value.length === 0 || value.length > MAX_NEXT_LENGTH) {
    return null;
  }
  if (!value.startsWith("/") || value.startsWith("//")) return null;
  if (value.includes("\\")) return null;
  if (/[\u0000-\u001f\u007f]/.test(value)) return null;

  let url: URL;
  try {
    url = new URL(value, PROBE_ORIGIN);
  } catch {
    return null;
  }
  if (url.origin !== PROBE_ORIGIN) return null;
  // Dot segments can collapse into a protocol-relative path (`/.//host` becomes `//host`), so the
  // normalised result is checked again. This also keeps the function idempotent.
  const path = `${url.pathname}${url.search}${url.hash}`;
  if (!path.startsWith("/") || path.startsWith("//") || path.startsWith("/\\")) return null;
  return path;
}

/** `/sign-in`, with `?next=` when the path is safe to return to. */
export function signInPath(next?: string | null): string {
  const safe = safeNextPath(next);
  return safe && safe !== "/" ? `/sign-in?next=${encodeURIComponent(safe)}` : "/sign-in";
}
