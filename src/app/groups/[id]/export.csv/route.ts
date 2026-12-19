import { getCurrentUser } from "@/lib/auth/session";
import { csvAttachment } from "@/lib/export/csv";
import { groupCsv } from "@/lib/export/queries";
import { requireMembership } from "@/lib/groups/membership";

export const dynamic = "force-dynamic";

/**
 * The group's expenses and payments as a CSV download. Signed-out visitors and non-members get the
 * same 404 as for an unknown group (a download link has no page to return to after signing in).
 */
export async function GET(
  _request: Request,
  { params }: { params: Promise<{ id: string }> },
): Promise<Response> {
  if (!(await getCurrentUser())) return new Response("Not found", { status: 404 });
  const access = await requireMembership((await params).id);
  // A byte order mark, so spreadsheets read the file as UTF-8.
  const body = `\uFEFF${await groupCsv(access)}`;
  return new Response(body, {
    headers: {
      "content-type": "text/csv; charset=utf-8",
      "content-disposition": csvAttachment(access.group.name),
      "cache-control": "no-store",
      "x-content-type-options": "nosniff",
    },
  });
}
