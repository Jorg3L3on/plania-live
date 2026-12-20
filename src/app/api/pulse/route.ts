import { readPulse } from "@/server/screen-data";
import { getViewer } from "@/server/viewer";

const NO_STORE = { "cache-control": "private, no-store" };

/**
 * What the open tab polls instead of re-rendering the page: a few numbers and an ETag. The read is cached and expired
 * by /api/sync, so a poll between syncs costs no query; an unchanged pulse answers 304 with no body. Owner's session
 * only, like the screen itself.
 */
export async function GET(request: Request) {
  const viewer = await getViewer();
  if (viewer.access !== "owner") return Response.json({ ok: false, error: "unauthorized" }, { status: 401, headers: NO_STORE });

  const pulse = await readPulse();
  const etag = `"${pulse.syncAt ?? 0}.${pulse.dueAt ?? 0}.${pulse.dataAt ?? 0}.${pulse.waiting}.${pulse.ideasAt ?? 0}"`;
  if (request.headers.get("if-none-match") === etag) return new Response(null, { status: 304, headers: { ...NO_STORE, etag } });
  return Response.json({ sync: pulse.syncAt, ok: pulse.ok, due: pulse.dueAt, data: pulse.dataAt, waiting: pulse.waiting, ideas: pulse.ideasAt }, { headers: { ...NO_STORE, etag } });
}
