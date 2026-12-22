/**
 * The two small doors beside /api/sync, with its same key (HMAC with PLANIA_LIGHT_SECRET, a fresh timestamp):
 *   /api/photos   one photo of a card that waits. Sending it again changes nothing, so it needs no replay claim.
 *   /api/pending  «does something wait for Plania?», asked every 30 s. The signature is checked first and the answer
 *                 comes from the cache, so asking costs no query and the database can sleep.
 * Built from injected parts, like `sync-route.ts`. Errors carry codes and field paths, never values.
 */
import type { z } from "zod";
import { pendingAskSchema, PHOTO_BYTES_MAX, photoUploadSchema, SCHEMA_VERSION } from "@/contract/light-contract";
import { jsonError } from "./owner-door";
import type { RateLimitResult } from "./rate-limit";
import { SIGNATURE_HEADER, TIMESTAMP_HEADER, verifySignature } from "./signature";
import { readCapped } from "./sync-route";

export type SignedDeps = { secret: string | undefined; secretNext?: string | undefined; now?: () => number };

async function readSigned<T extends z.ZodType>(request: Request, deps: SignedDeps, schema: T, max: number): Promise<{ data: z.infer<T> } | Response> {
  if (!deps.secret) return jsonError(503, "not_configured");
  const bytes = await readCapped(request, max);
  if (!bytes) return jsonError(413, "too_large");
  const rawBody = new TextDecoder().decode(bytes);
  const check = verifySignature({
    secrets: [deps.secret, deps.secretNext].filter((s): s is string => !!s),
    rawBody,
    signature: request.headers.get(SIGNATURE_HEADER),
    timestamp: request.headers.get(TIMESTAMP_HEADER),
    now: deps.now?.(),
  });
  if (!check.ok) return jsonError(401, check.reason);
  let json: unknown;
  try {
    json = JSON.parse(rawBody);
  } catch {
    return jsonError(400, "bad_json");
  }
  if ((json as { schema_version?: unknown } | null)?.schema_version !== SCHEMA_VERSION) return jsonError(409, "schema_version_mismatch");
  const parsed = schema.safeParse(json);
  if (!parsed.success) return jsonError(422, "contract", [...new Set(parsed.error.issues.map((i) => i.path.join(".") || "body"))]);
  return { data: parsed.data };
}

export type PhotoRouteDeps = SignedDeps & { rateLimit: (request: Request) => Promise<RateLimitResult>; put: (id: string, jpeg: string) => Promise<void> };

export function createPhotoRoute(deps: PhotoRouteDeps) {
  return async (request: Request): Promise<Response> => {
    if (!deps.secret) return jsonError(503, "not_configured");
    try {
      if (!(await deps.rateLimit(request)).ok) return jsonError(429, "rate_limited");
    } catch {
      return jsonError(503, "storage_unavailable");
    }
    const read = await readSigned(request, deps, photoUploadSchema, Math.ceil((PHOTO_BYTES_MAX * 4) / 3) + 1024);
    if (read instanceof Response) return read;
    // Only a JPEG is ever stored, whatever the body calls itself: it is served back as one.
    if (!read.data.jpeg.startsWith("/9j/")) return jsonError(422, "contract", ["jpeg"]);
    try {
      await deps.put(read.data.id, read.data.jpeg);
    } catch {
      return jsonError(503, "storage_unavailable");
    }
    return Response.json({ ok: true }, { headers: { "cache-control": "no-store" } });
  };
}

export function createPendingRoute(deps: SignedDeps & { pending: () => Promise<boolean> }) {
  return async (request: Request): Promise<Response> => {
    const read = await readSigned(request, deps, pendingAskSchema, 1024);
    if (read instanceof Response) return read;
    try {
      return Response.json({ ok: true, pending: await deps.pending() }, { headers: { "cache-control": "no-store" } });
    } catch {
      return jsonError(503, "storage_unavailable");
    }
  };
}
