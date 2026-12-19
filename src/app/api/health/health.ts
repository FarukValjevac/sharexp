/** Builds the /api/health response; `ping` rejects when the database is unreachable. */
export async function healthResponse(ping: () => Promise<void>): Promise<Response> {
  const headers = { "cache-control": "no-store" };
  try {
    await ping();
    return Response.json({ status: "ok", db: "ok" }, { status: 200, headers });
  } catch (error) {
    console.error("Health check: database unreachable", error);
    return Response.json({ status: "error", db: "error" }, { status: 503, headers });
  }
}
