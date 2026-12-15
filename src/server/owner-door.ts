/**
 * Shared checks for the small owner-only JSON endpoints (`/api/push`, `/api/vitals`): the owner's session cookie
 * (the `/` door's key, nothing else) and, for writes, an `Origin` equal to Light's own. Pure apart from the
 * injected `access`, so the handlers are tested without Next or Better Auth. Errors carry codes and field paths,
 * never a value from the request.
 */
import type { z } from "zod";
import type { Access } from "./access";

export type OwnerDoorDeps = {
  /** The viewer's access, from the session cookie (`getViewer()` in the route binding). */
  access: () => Promise<Access>;
  /** `lightOrigin()`: scheme, host and port, no trailing slash. */
  origin: string;
};

export function jsonError(status: number, error: string, fields?: string[]) {
  return Response.json(
    { ok: false, error, ...(fields && { fields }) },
    { status, headers: { "cache-control": "no-store" } },
  );
}

/** null when the request may go on; otherwise the answer to send. */
export async function guardOwner(request: Request, deps: OwnerDoorDeps, opts: { sameOrigin: boolean }): Promise<Response | null> {
  if (opts.sameOrigin && request.headers.get("origin") !== deps.origin) return jsonError(403, "bad_origin");
  let access: Access;
  try {
    access = await deps.access();
  } catch {
    return jsonError(503, "unavailable");
  }
  if (access !== "owner") return jsonError(401, "unauthorized");
  return null;
}

/** Reads a small JSON body and validates it; on failure the answer lists field paths only. */
export async function readJson<T extends z.ZodType>(
  request: Request,
  schema: T,
  maxBytes: number,
): Promise<{ ok: true; data: z.infer<T> } | { ok: false; response: Response }> {
  const declared = Number(request.headers.get("content-length") ?? "0");
  if (declared > maxBytes) return { ok: false, response: jsonError(413, "too_large") };
  let raw: string;
  try {
    raw = await request.text();
  } catch {
    return { ok: false, response: jsonError(400, "bad_body") };
  }
  if (Buffer.byteLength(raw, "utf8") > maxBytes) return { ok: false, response: jsonError(413, "too_large") };
  let json: unknown;
  try {
    json = JSON.parse(raw);
  } catch {
    return { ok: false, response: jsonError(400, "bad_json") };
  }
  const parsed = schema.safeParse(json);
  if (!parsed.success) {
    const fields = [...new Set(parsed.error.issues.map((i) => i.path.map(String).join(".") || "body"))];
    return { ok: false, response: jsonError(422, "invalid", fields) };
  }
  return { ok: true, data: parsed.data };
}
