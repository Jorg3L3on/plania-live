import { getDb } from "@/db";
import { getPhoto } from "@/server/answers";
import { getViewer } from "@/server/viewer";

/** A photo of something that waits: the owner's session only. Kept ten minutes by the browser, never by a shared cache. */
export async function GET(_request: Request, { params }: RouteContext<"/api/photo/[id]">) {
  const viewer = await getViewer();
  if (viewer.access !== "owner") return new Response(null, { status: 401, headers: { "cache-control": "no-store" } });
  const { id } = await params;
  const jpeg = await getPhoto(getDb(), id).catch(() => null);
  if (!jpeg) return new Response(null, { status: 404, headers: { "cache-control": "no-store" } });
  return new Response(new Uint8Array(jpeg), { headers: { "content-type": "image/jpeg", "cache-control": "private, max-age=600", "x-content-type-options": "nosniff" } });
}
