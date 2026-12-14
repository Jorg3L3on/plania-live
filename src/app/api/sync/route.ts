import { lightSnapshotSchema, SCHEMA_VERSION } from "@/contract/light-contract";
import { getDb } from "@/db";
import { applySnapshot, getLastAcceptedMs, recordSchemaMismatch } from "@/server/apply-snapshot";
import { clientIp, hitRateLimit, SYNC_RATE_LIMIT } from "@/server/rate-limit";
import { SIGNATURE_HEADER, TIMESTAMP_HEADER, verifySignature } from "@/server/signature";

const MAX_BODY_BYTES = 1_000_000;

function fail(status: number, error: string) {
  return Response.json({ ok: false, error }, { status, headers: { "cache-control": "no-store" } });
}

/**
 * Only Plania local calls this. Auth is the HMAC signature alone: no cookies, no MCP tokens.
 * The response carries the pending ideas, so Light never has to open a connection to the Mac.
 */
export async function POST(request: Request) {
  const secret = process.env.PLANIA_LIGHT_SECRET;
  if (!secret) return fail(503, "not_configured");

  const db = getDb();
  // Before reading the body or touching the signature, so a flood costs one upsert per request.
  const limited = await hitRateLimit(db, `sync:${clientIp(request)}`, SYNC_RATE_LIMIT);
  if (!limited.ok) {
    return Response.json(
      { ok: false, error: "rate_limited" },
      { status: 429, headers: { "cache-control": "no-store", "retry-after": String(limited.retryAfterS) } },
    );
  }

  const rawBody = await request.text();
  if (rawBody.length > MAX_BODY_BYTES) return fail(413, "too_large");

  const check = verifySignature({
    secret,
    rawBody,
    signature: request.headers.get(SIGNATURE_HEADER),
    timestamp: request.headers.get(TIMESTAMP_HEADER),
    lastAcceptedMs: await getLastAcceptedMs(db),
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
    await recordSchemaMismatch(db, version, check.timestampMs);
    return fail(409, "schema_version_mismatch");
  }

  const parsed = lightSnapshotSchema.safeParse(json);
  if (!parsed.success) {
    // Only paths, never values: a rejected payload may be exactly the thing that must not leak.
    const fields = parsed.error.issues.map((i) => i.path.join("."));
    return Response.json({ ok: false, error: "contract", fields }, { status: 422 });
  }

  const result = await applySnapshot(db, parsed.data, check.timestampMs);
  return Response.json(result, { headers: { "cache-control": "no-store" } });
}
