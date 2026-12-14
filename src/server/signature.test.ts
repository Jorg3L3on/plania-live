import { describe, expect, it } from "vitest";
import { MAX_SKEW_MS, sign, verifySignature } from "./signature";

const secret = "test-secret";
const now = 1_765_000_000_000;
const body = '{"hello":"world"}';
const ts = String(now);

describe("verifySignature", () => {
  it("accepts a correct signature", () => {
    const r = verifySignature({ secret, rawBody: body, signature: sign(secret, ts, body), timestamp: ts, now });
    expect(r).toEqual({ ok: true, timestampMs: now });
  });

  it("rejects missing headers", () => {
    expect(verifySignature({ secret, rawBody: body, signature: null, timestamp: ts, now })).toMatchObject({
      reason: "missing",
    });
  });

  it("rejects a tampered body", () => {
    const sig = sign(secret, ts, body);
    expect(verifySignature({ secret, rawBody: body + " ", signature: sig, timestamp: ts, now })).toMatchObject({
      reason: "bad_signature",
    });
  });

  it("rejects the wrong secret and malformed signatures", () => {
    const sig = sign("other", ts, body);
    expect(verifySignature({ secret, rawBody: body, signature: sig, timestamp: ts, now }).ok).toBe(false);
    expect(verifySignature({ secret, rawBody: body, signature: "zz", timestamp: ts, now }).ok).toBe(false);
  });

  it("rejects clock skew over 5 minutes", () => {
    const old = String(now - MAX_SKEW_MS - 1);
    const r = verifySignature({ secret, rawBody: body, signature: sign(secret, old, body), timestamp: old, now });
    expect(r).toMatchObject({ reason: "skew" });
  });

  it("rejects a replay of the same or an older request", () => {
    const sig = sign(secret, ts, body);
    expect(
      verifySignature({ secret, rawBody: body, signature: sig, timestamp: ts, now, lastAcceptedMs: now }),
    ).toMatchObject({ reason: "replay" });
  });
});
