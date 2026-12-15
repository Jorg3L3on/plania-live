/**
 * The /api/sync pipeline, built from injected parts (like `mcp/handler.ts`) so tests can drive
 * it with signed requests and an in-memory store. `src/app/api/sync/route.ts` binds it to Neon.
 */
import { lightSnapshotSchema, SCHEMA_VERSION, type LightSnapshot, type SyncResponse } from "@/contract/light-contract";
import type { RateLimitResult } from "./rate-limit";
import { SIGNATURE_HEADER, TIMESTAMP_HEADER, verifySignature } from "./signature";

const MAX_BODY_BYTES = 1_000_000;

export type SyncRouteDeps = {
  secret: string | undefined;
  rateLimit: (request: Request) => Promise<RateLimitResult>;
  lastAcceptedMs: () => Promise<number | null>;
  recordSchemaMismatch: (version: unknown, requestTsMs: number) => Promise<void>;
  applySnapshot: (snap: LightSnapshot, requestTsMs: number) => Promise<SyncResponse>;
  now?: () => number;
};

function fail(status: number, error: string) {
  return Response.json({ ok: false, error }, { status, headers: { "cache-control": "no-store" } });
}

/**
 * Only Plania local calls this. Auth is the HMAC signature alone: no cookies, no MCP tokens.
 * The response carries the pending ideas, so Light never has to open a connection to the Mac.
 */
export function createSyncRoute(deps: SyncRouteDeps): (request: Request) => Promise<Response> {
  return async (request) => {
    if (!deps.secret) return fail(503, "not_configured");

    // Before reading the body or touching the signature, so a flood costs one upsert per request.
    const limited = await deps.rateLimit(request);
    if (!limited.ok) {
      return Response.json(
        { ok: false, error: "rate_limited" },
        { status: 429, headers: { "cache-control": "no-store", "retry-after": String(limited.retryAfterS) } },
      );
    }

    const rawBody = await request.text();
    if (rawBody.length > MAX_BODY_BYTES) return fail(413, "too_large");

    const check = verifySignature({
      secret: deps.secret,
      rawBody,
      signature: request.headers.get(SIGNATURE_HEADER),
      timestamp: request.headers.get(TIMESTAMP_HEADER),
      lastAcceptedMs: await deps.lastAcceptedMs(),
      now: deps.now?.(),
    });
    if (!check.ok) return fail(401, check.reason);

    let json: unknown;
    try {
      json = JSON.parse(rawBody);
    } catch {
      return fail(400, "bad_json");
    }

    const version = (json as { schema_version?: unknown } | null)?.schema_version;
    if (version !== SCHEMA_VERSION) {
      // Plania speaks a contract this deploy doesn't know: store none of the snapshot, only the
      // version it sent, so the screen can say «Actualiza Plania Light».
      await deps.recordSchemaMismatch(version, check.timestampMs);
      return fail(409, "schema_version_mismatch");
    }

    const parsed = lightSnapshotSchema.safeParse(json);
    if (!parsed.success) {
      // Only paths, never values: a rejected payload may be exactly the thing that must not leak.
      const fields = parsed.error.issues.map((i) => i.path.join("."));
      return Response.json({ ok: false, error: "contract", fields }, { status: 422 });
    }

    let result: SyncResponse;
    try {
      result = await deps.applySnapshot(parsed.data, check.timestampMs);
    } catch {
      // The database error itself may quote snapshot values: say only that storing failed.
      // Nothing was stored (one batch), so Plania simply retries with its next send.
      return fail(503, "storage_unavailable");
    }
    return Response.json(result, { headers: { "cache-control": "no-store" } });
  };
}
