import { createHmac, timingSafeEqual } from "node:crypto";

export const SIGNATURE_HEADER = "x-plania-signature";
export const TIMESTAMP_HEADER = "x-plania-timestamp";
export const MAX_SKEW_MS = 5 * 60 * 1000;

/** HMAC-SHA256 over `${timestampMs}.${rawBody}`, hex encoded. Plania local signs the same way. */
export function sign(secret: string, timestampMs: string, rawBody: string): string {
  return createHmac("sha256", secret).update(`${timestampMs}.${rawBody}`).digest("hex");
}

export type VerifyResult =
  | { ok: true; timestampMs: number }
  | { ok: false; reason: "missing" | "bad_timestamp" | "skew" | "replay" | "bad_signature" };

export function verifySignature(opts: {
  secret: string;
  rawBody: string;
  signature: string | null;
  timestamp: string | null;
  now?: number;
  /** Timestamp (ms) of the last accepted request; the new one must be strictly newer. */
  lastAcceptedMs?: number | null;
}): VerifyResult {
  const { secret, rawBody, signature, timestamp } = opts;
  const now = opts.now ?? Date.now();
  if (!signature || !timestamp) return { ok: false, reason: "missing" };
  if (!/^\d{13}$/.test(timestamp)) return { ok: false, reason: "bad_timestamp" };

  const ts = Number(timestamp);
  if (Math.abs(now - ts) > MAX_SKEW_MS) return { ok: false, reason: "skew" };

  const expected = Buffer.from(sign(secret, timestamp, rawBody), "hex");
  const given = /^[0-9a-f]{64}$/i.test(signature) ? Buffer.from(signature, "hex") : Buffer.alloc(0);
  if (given.length !== expected.length || !timingSafeEqual(given, expected)) {
    return { ok: false, reason: "bad_signature" };
  }

  // Checked after the signature so an unsigned request can't probe replay state.
  if (opts.lastAcceptedMs != null && ts <= opts.lastAcceptedMs) return { ok: false, reason: "replay" };
  return { ok: true, timestampMs: ts };
}
