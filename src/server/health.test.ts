/**
 * Salud's data (heartbeat strip, web vitals on PGlite) and `/api/vitals`, including its error paths never echoing
 * a value.
 */
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import type { Db } from "@/db";
import { syncBeat, webVitals } from "@/db/schema";
import { createTestDb } from "@/db/test-db";
import type { Access } from "./access";
import { createVitalsRoute, getBeats, getVitals, insertVital, VITALS_MAX } from "./health";
import type { RateLimitResult } from "./rate-limit";

const T0 = new Date("2026-12-14T12:00:00.000Z");
const CANARY = "CANARY7q";
const ORIGIN = "https://light.example.com";

describe("on Postgres", () => {
  let db: Db;
  let close: () => Promise<void>;
  beforeEach(async () => {
    ({ db, close } = await createTestDb());
  });
  afterEach(async () => {
    await close();
  });

  it("returns the buckets of the last 24 h, oldest first", async () => {
    const at = (h: number) => new Date(T0.getTime() - h * 3_600_000);
    await db.insert(syncBeat).values([
      { bucket: at(1), syncs: 12, rejected: 0 },
      { bucket: at(25), syncs: 5, rejected: 1 },
      { bucket: at(23), syncs: 3, rejected: 2 },
    ]);
    expect(await getBeats(db, T0)).toEqual([
      { bucket: at(23), syncs: 3, rejected: 2 },
      { bucket: at(1), syncs: 12, rejected: 0 },
    ]);
  });

  it("summarises the 75th percentile per metric, one entry per metric", async () => {
    for (const v of [100, 200, 300, 400, 500]) await insertVital(db, { metric: "LCP", value: v, route: "/" });
    await insertVital(db, { metric: "CLS", value: 0.1, route: "/p/[slug]" });
    expect(await getVitals(db)).toEqual([
      { metric: "LCP", p75: 400, samples: 5 },
      { metric: "INP", p75: null, samples: 0 },
      { metric: "CLS", p75: 0.1, samples: 1 },
      { metric: "TTFB", p75: null, samples: 0 },
      { metric: "FCP", p75: null, samples: 0 },
    ]);
  });

  it("keeps the ring at 500 samples", async () => {
    await db.insert(webVitals).values(Array.from({ length: VITALS_MAX }, (_, i) => ({ metric: "INP", value: i, route: "/" })));
    await insertVital(db, { metric: "INP", value: 9999, route: "/" });
    expect(await db.$count(webVitals)).toBe(VITALS_MAX);
  });
});

describe("/api/vitals", () => {
  function setup(opts: { access?: Access; limited?: RateLimitResult; fail?: boolean } = {}) {
    const inserted: unknown[] = [];
    const POST = createVitalsRoute({
      access: async () => opts.access ?? "owner",
      origin: ORIGIN,
      rateLimit: async () => opts.limited ?? { ok: true },
      insert: async (v) => {
        if (opts.fail) throw new Error(`db down ${CANARY}`);
        inserted.push(v);
      },
    });
    return { POST, inserted };
  }

  const req = (body: unknown, origin = ORIGIN) =>
    new Request(`${ORIGIN}/api/vitals`, {
      method: "POST",
      headers: { "content-type": "application/json", origin },
      body: typeof body === "string" ? body : JSON.stringify(body),
    });

  async function clean(res: Response, status: number, error: string) {
    const text = await res.text();
    expect(res.status).toBe(status);
    expect(JSON.parse(text).error).toBe(error);
    expect(text).not.toContain(CANARY);
    return JSON.parse(text);
  }

  it("stores a valid sample and answers 204", async () => {
    const { POST, inserted } = setup();
    const res = await POST(req({ metric: "LCP", value: 1234.5, route: "/p/[slug]" }));
    expect(res.status).toBe(204);
    expect(inserted).toEqual([{ metric: "LCP", value: 1234.5, route: "/p/[slug]" }]);
  });

  it("refuses every error path without echoing a value", async () => {
    const canary = { metric: CANARY, value: CANARY, route: `/p/${CANARY}`, [CANARY]: CANARY };
    await clean(await setup({ access: "anonymous" }).POST(req(canary)), 401, "unauthorized");
    await clean(await setup({ access: "denied" }).POST(req(canary)), 401, "unauthorized");
    await clean(await setup().POST(req(canary, `https://${CANARY}.example`)), 403, "bad_origin");
    await clean(await setup({ limited: { ok: false, retryAfterS: 9 } }).POST(req(canary)), 429, "rate_limited");
    await clean(await setup().POST(req(`{"${CANARY}"`)), 400, "bad_json");
    const invalid = await clean(await setup().POST(req(canary)), 422, "invalid");
    expect(invalid.fields).toEqual(expect.arrayContaining(["metric", "value", "route"]));
    await clean(await setup().POST(req({ metric: "LCP", value: 600_001, route: "/" })), 422, "invalid");
    await clean(await setup().POST(req({ metric: "LCP", value: -1, route: "/" })), 422, "invalid");
    await clean(await setup().POST(req(CANARY.repeat(500))), 413, "too_large");
    await clean(await setup({ fail: true }).POST(req({ metric: "LCP", value: 1, route: "/" })), 503, "storage_unavailable");
  });
});
