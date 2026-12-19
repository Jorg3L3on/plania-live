import { createHmac, timingSafeEqual } from "node:crypto";

export const SIGNATURE_HEADER = "x-plania-signature";
export const TIMESTAMP_HEADER = "x-plania-timestamp";
export const MAX_SKEW_MS = 5 * 60 * 1000;

/** HMAC-SHA256 over `${timestampMs}.${rawBody}`, hex encoded. Plania local signs the same way. */
export function sign(secret: string, timestampMs: string, rawBody: string): string {
  return createHmac("sha256", secret).update(`${timestampMs}.${rawBody}`).digest("hex");
}

export type VerifyFailure = "missing" | "bad_timestamp" | "skew" | "bad_signature";
export type VerifyResult = { ok: true; timestampMs: number } | { ok: false; reason: VerifyFailure };

/**
 * Checks headers, clock skew and the signature. `secrets` holds the current secret and, while it is being
 * rotated, the next one (`PLANIA_LIGHT_SECRET_NEXT`): a signature valid under either passes. Every secret is
 * compared in constant time and all of them are always compared, so timing says nothing about which matched.
 *
 * The replay guard is not here: `/api/sync` claims the timestamp in the database with one conditional write
 * (`claimRequestTs` in `apply-snapshot.ts`), so two concurrent requests can't both pass.
 */
export function verifySignature(opts: {
  secrets: readonly string[];
  rawBody: string;
  signature: string | null;
  timestamp: string | null;
  now?: number;
}): VerifyResult {
  const { rawBody, signature, timestamp } = opts;
  const secrets = opts.secrets.filter(Boolean);
  const now = opts.now ?? Date.now();
  if (!signature || !timestamp) return { ok: false, reason: "missing" };
  if (!/^\d{13}$/.test(timestamp)) return { ok: false, reason: "bad_timestamp" };

  const ts = Number(timestamp);
  if (Math.abs(now - ts) > MAX_SKEW_MS) return { ok: false, reason: "skew" };

  const wellFormed = /^[0-9a-f]{64}$/i.test(signature);
  // A malformed signature still goes through the same comparisons (against zeros), then fails.
  const given = wellFormed ? Buffer.from(signature, "hex") : Buffer.alloc(32);
  let match = false;
  for (const secret of secrets) {
    const expected = Buffer.from(sign(secret, timestamp, rawBody), "hex");
    // No short-circuit: every secret is compared.
    match = timingSafeEqual(given, expected) || match;
  }
  if (!wellFormed || !match) return { ok: false, reason: "bad_signature" };
  return { ok: true, timestampMs: ts };
}
