/**
 * The /api/sync pipeline, built from injected parts (like `mcp/handler.ts`) so tests can drive
 * it with signed requests and an in-memory store. `src/app/api/sync/route.ts` binds it to Postgres
 * and to Next (cache expiry, `after`); nothing here imports Next.
 */
import { lightSnapshotSchema, SCHEMA_VERSION, type LightSnapshot, type SyncResponse } from "@/contract/light-contract";
import type { WaitingPush } from "./push";
import type { RateLimitResult } from "./rate-limit";
import { SIGNATURE_HEADER, TIMESTAMP_HEADER, verifySignature } from "./signature";

/** Counted in bytes (UTF-8 as sent), both from `content-length` and on what is actually read. */
export const MAX_BODY_BYTES = 1_000_000;

/** How many field paths a contract failure writes into the audit row. */
const AUDIT_PATHS = 5;

/** What the claim returns: the stored state before this request, which decides the heartbeat fast path. */
export type StoredSyncState = {
  lastOk: boolean;
  schemaVersion: number | null;
  counts: { projects: number; activity: number } | null;
  /** Total `te_toca.count` in the last stored snapshot. */
  waiting: number;
};

export type ApplyOutcome = {
  /** Exactly the HTTP body. */
  response: SyncResponse;
  /** true when only `sync_state` (and the idea and answer updates) were written: a heartbeat over an unchanged shape. */
  fastPath: boolean;
  /** Set when the stored total of waiting things rose: one notification goes out, after the response. */
  push: WaitingPush | null;
};

export type SyncRejection = "sync_rejected" | "sync_schema_mismatch";

/** Told after something was stored, once the response is decided (cache expiry, push). Must not throw. */
export type AfterSync = { snapshot: boolean; ideasChanged: boolean; answersChanged: boolean; push: WaitingPush | null };

export type SyncRouteDeps = {
  secret: string | undefined;
  /** Optional second secret, so the secret can be rotated: a signature valid under either passes. */
  secretNext?: string | undefined;
  rateLimit: (request: Request) => Promise<RateLimitResult>;
  /**
   * One conditional write that claims the signed timestamp: succeeds only when the stored one is older.
   * Returns the stored state, or null when the claim failed (a replay, or a concurrent request got there first).
   */
  claimRequestTs: (requestTsMs: number) => Promise<StoredSyncState | null>;
  recordSchemaMismatch: (version: unknown) => Promise<void>;
  applySnapshot: (snap: LightSnapshot, requestTsMs: number, prev: StoredSyncState) => Promise<ApplyOutcome>;
  /** Audit row plus the heartbeat strip's `rejected` count. Not called for rate-limited requests. */
  recordRejected?: (kind: SyncRejection, detail: string) => Promise<void>;
  afterStored?: (info: AfterSync) => void;
  now?: () => number;
};

function fail(status: number, error: string) {
  return Response.json({ ok: false, error }, { status, headers: { "cache-control": "no-store" } });
}

/** Reads at most `max` bytes; null as soon as the body passes it. */
export async function readCapped(request: Request, max: number): Promise<Uint8Array | null> {
  if (!request.body) return new Uint8Array(0);
  const reader = request.body.getReader();
  const chunks: Uint8Array[] = [];
  let total = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    total += value.byteLength;
    if (total > max) {
      await reader.cancel().catch(() => {});
      return null;
    }
    chunks.push(value);
  }
  const out = new Uint8Array(total);
  let at = 0;
  for (const c of chunks) {
    out.set(c, at);
    at += c.byteLength;
  }
  return out;
}

/**
 * Only Plania local calls this. Auth is the HMAC signature alone: no cookies, no MCP tokens.
 * The response carries the pending ideas and answers, so Light never has to open a connection to the Mac.
 */
export function createSyncRoute(deps: SyncRouteDeps): (request: Request) => Promise<Response> {
  const reject = async (status: number, kind: SyncRejection, reason: string, detail = reason) => {
    try {
      await deps.recordRejected?.(kind, detail);
    } catch {
      // The audit must not change the answer.
    }
    return fail(status, reason);
  };

  return async (request) => {
    if (!deps.secret) return fail(503, "not_configured");

    // Before reading the body or touching the signature, so a flood costs one upsert per request
    // (and no audit row: a flood must stay cheap).
    const limited = await deps.rateLimit(request);
    if (!limited.ok) {
      return Response.json(
        { ok: false, error: "rate_limited" },
        { status: 429, headers: { "cache-control": "no-store", "retry-after": String(limited.retryAfterS) } },
      );
    }

    // A declared length over the limit is refused before reading anything; a missing one is fine.
    const declared = request.headers.get("content-length");
    if (declared !== null && /^\d+$/.test(declared.trim()) && Number(declared) > MAX_BODY_BYTES) {
      return reject(413, "sync_rejected", "too_large");
    }
    const bytes = await readCapped(request, MAX_BODY_BYTES);
    if (!bytes) return reject(413, "sync_rejected", "too_large");
    const rawBody = new TextDecoder().decode(bytes);

    const check = verifySignature({
      secrets: [deps.secret, deps.secretNext].filter((s): s is string => !!s),
      rawBody,
      signature: request.headers.get(SIGNATURE_HEADER),
      timestamp: request.headers.get(TIMESTAMP_HEADER),
      now: deps.now?.(),
    });
    if (!check.ok) return reject(401, "sync_rejected", check.reason);

    // After the signature (an unsigned request can't probe or move replay state) and before anything else is
    // stored. A request that loses the claim, concurrent or replayed, is a replay.
    let prev: StoredSyncState | null;
    try {
      prev = await deps.claimRequestTs(check.timestampMs);
    } catch {
      return reject(503, "sync_rejected", "storage_unavailable");
    }
    if (!prev) return reject(401, "sync_rejected", "replay");

    let json: unknown;
    try {
      json = JSON.parse(rawBody);
    } catch {
      return reject(400, "sync_rejected", "bad_json");
    }

    const version = (json as { schema_version?: unknown } | null)?.schema_version;
    if (version !== SCHEMA_VERSION) {
      // Plania speaks a contract this deploy doesn't know: store none of the snapshot, only the
      // version it sent, so the screen can say «Actualiza Plania Light».
      try {
        await deps.recordSchemaMismatch(version);
      } catch {
        return reject(503, "sync_rejected", "storage_unavailable");
      }
      safely(deps.afterStored, { snapshot: false, ideasChanged: false, answersChanged: false, push: null });
      return reject(409, "sync_schema_mismatch", "schema_version_mismatch");
    }

    const parsed = lightSnapshotSchema.safeParse(json);
    if (!parsed.success) {
      // Only paths, never values: a rejected payload may be exactly the thing that must not leak.
      const fields = parsed.error.issues.map((i) => i.path.join("."));
      await reject(422, "sync_rejected", "contract", `contract ${fields.slice(0, AUDIT_PATHS).join(",")}`);
      return Response.json({ ok: false, error: "contract", fields }, { status: 422, headers: { "cache-control": "no-store" } });
    }

    let outcome: ApplyOutcome;
    try {
      outcome = await deps.applySnapshot(parsed.data, check.timestampMs, prev);
    } catch {
      // The database error itself may quote snapshot values: say only that storing failed.
      // Nothing was stored (one batch), so Plania simply retries with its next send.
      return reject(503, "sync_rejected", "storage_unavailable");
    }

    safely(deps.afterStored, {
      snapshot: true,
      ideasChanged: parsed.data.idea_updates.length > 0,
      answersChanged: parsed.data.answer_updates.length + outcome.response.pending_answers.length > 0,
      push: outcome.push,
    });
    // Built field by field so nothing internal can reach the body.
    const { ok, schema_version, pending_ideas, pending_answers, wanted_photos } = outcome.response;
    const body: SyncResponse = { ok, schema_version, pending_ideas, pending_answers, wanted_photos };
    return Response.json(body, { headers: { "cache-control": "no-store" } });
  };
}

function safely(fn: ((info: AfterSync) => void) | undefined, info: AfterSync) {
  try {
    fn?.(info);
  } catch {
    // Cache expiry or scheduling a push must never fail the sync.
  }
}
