import { exportAttachment } from "@/lib/account/export";
import { exportUserData } from "@/lib/account/export-queries";
import { getCurrentUser } from "@/lib/auth/session";

export const dynamic = "force-dynamic";

/**
 * The signed-in user's data as a JSON download (format in docs/data-export.md). Signed-out visitors
 * get a 404, like the group CSV: a download link has no page to return to after signing in.
 */
export async function GET(): Promise<Response> {
  const user = await getCurrentUser();
  if (!user) return new Response("Not found", { status: 404 });
  const now = new Date();
  const data = await exportUserData(user.id, now);
  return new Response(`${JSON.stringify(data, null, 2)}\n`, {
    headers: {
      "content-type": "application/json; charset=utf-8",
      "content-disposition": exportAttachment(now),
      "cache-control": "no-store",
      "x-content-type-options": "nosniff",
    },
  });
}
