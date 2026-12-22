/**
 * The Drizzle queries against a real Postgres (PGlite, in process) with the migrations from
 * `drizzle/` applied: `applySnapshot`, the ideas store, the rate limiter and the usage page.
 */
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { RAIL_COLUMNS, syncResponseSchema, type LightSnapshot } from "@/contract/light-contract";
import type { Db } from "@/db";
import { activity, projects, rateLimit, syncState } from "@/db/schema";
import { createTestDb } from "@/db/test-db";
import { applySnapshot, getLastAcceptedMs, recordSchemaMismatch } from "./apply-snapshot";
import { addIdea, deleteIdea, IDEAS_PER_DAY } from "./ideas";
import { dbIdeaStore } from "./ideas-db";
import { hitRateLimit, SYNC_RATE_LIMIT } from "./rate-limit";
import { estimateHeadroom, getUsage } from "./usage";

const T0 = Date.parse("2026-12-14T12:00:00.000Z");
const HOUR = 3_600_000;

const emptyData = {
  initiatives: [],
  ideas: [],
  running: [],
  te_toca: { count: 0, items: [] },
  rail: {
    columns: Object.fromEntries(RAIL_COLUMNS.map((c) => [c, { count: 0, in_progress: false }])) as never,
    next_key: null,
    paused: false,
  },
};

function snapshot(over: Partial<LightSnapshot> = {}, slugs = ["filo", "mic"]): LightSnapshot {
  const at = new Date(T0).toISOString();
  return {
    schema_version: 4,
    plania_version: "0.9.0",
    heartbeat: false,
    sent_at: at,
    next_beat_by: at,
    totals: { in_review: 0, open: 1, done: 0 },
    headline: { primary: "Nadie trabaja ahora.", waiting: "" },
    projects: slugs.map((slug) => ({ slug, title: slug.toUpperCase(), headline: "", paused: false, changed_at: at, data: emptyData })),
    activity: [],
    idea_updates: [],
    answer_updates: [],
    ...over,
  };
}

let db: Db;
let close: () => Promise<void>;

beforeEach(async () => {
  ({ db, close } = await createTestDb());
});
afterEach(async () => {
  await close();
});

describe("applySnapshot on Postgres", () => {
  it("replaces projects and activity, records the sync and counts it", async () => {
    await applySnapshot(
      db,
      snapshot({ activity: [{ project_slug: "filo", at: new Date(T0).toISOString(), kind: "pr", line: "PR #3 abierto" }] }),
      T0,
      new Date(T0),
    );
    const res = await applySnapshot(db, snapshot({}, ["filo"]), T0 + 1000, new Date(T0 + 1000));

    expect(syncResponseSchema.parse(res.response)).toEqual({ ok: true, schema_version: 4, pending_ideas: [], pending_answers: [], wanted_photos: [] });
    expect((await db.select().from(projects)).map((p) => p.slug)).toEqual(["filo"]);
    expect(await db.select().from(activity)).toEqual([]);
    const [state] = await db.select().from(syncState);
    expect(state).toMatchObject({ lastOk: true, syncCount: 2, lastRequestTs: String(T0 + 1000), counts: { projects: 1, activity: 0 } });
    expect(await getLastAcceptedMs(db)).toBe(T0 + 1000);
  });

  it("stores by when the next beat should land, on Light's clock, on the full and the fast path", async () => {
    const gap = (ms: number) => new Date(T0 + ms).toISOString();
    await applySnapshot(db, snapshot({ next_beat_by: gap(15 * 60_000) }), T0, new Date(T0 + 7000));
    let [state] = await db.select().from(syncState);
    expect(state!.nextBeatBy).toEqual(new Date(T0 + 7000 + 15 * 60_000));
    // A heartbeat over the same shape takes the fast path and still moves the promise.
    const res = await applySnapshot(db, snapshot({ heartbeat: true, next_beat_by: gap(30_000) }), T0 + 1000, new Date(T0 + 9000));
    expect(res.fastPath).toBe(true);
    [state] = await db.select().from(syncState);
    expect(state!.nextBeatBy).toEqual(new Date(T0 + 9000 + 30_000));
  });

  it("keeps at most 300 activity rows", async () => {
    const line = (i: number) => ({ project_slug: "filo", at: new Date(T0 - i * 1000).toISOString(), kind: "k", line: `evento ${i}` });
    for (let round = 0; round < 3; round++) {
      await applySnapshot(db, snapshot({ activity: Array.from({ length: 300 }, (_, i) => line(i)) }), T0 + round, new Date(T0 + round));
    }
    expect(await db.$count(activity)).toBe(300);
  });

  it("hands back pending ideas and moves them on as Plania reports, never backwards", async () => {
    await applySnapshot(db, snapshot(), T0, new Date(T0));
    const store = dbIdeaStore(db);
    const added = await addIdea(store, { project: "filo", text: "  probar con PGlite  ", source: "screen" }, new Date(T0));
    if (!added.ok) throw new Error(added.error);
    const id = added.idea.id;

    const first = await applySnapshot(db, snapshot(), T0 + 1000, new Date(T0 + 1000));
    expect(first.response.pending_ideas).toEqual([
      { id, project_slug: "filo", text: "probar con PGlite", source: "screen", created_at: expect.stringMatching(/^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d\.\d{3}Z$/) },
    ]);
    expect(syncResponseSchema.safeParse(first.response).success).toBe(true);

    const received = await applySnapshot(db, snapshot({ idea_updates: [{ id, status: "received" }] }), T0 + 2000, new Date(T0 + 2000));
    expect(received.response.pending_ideas).toEqual([]);
    expect((await store.list({ limit: 5 }))[0].status).toBe("delivered");

    await applySnapshot(db, snapshot({ idea_updates: [{ id, status: "accepted", plania_key: "FIL-60" }] }), T0 + 3000, new Date(T0 + 3000));
    // A late `received` doesn't undo `accepted`.
    await applySnapshot(db, snapshot({ idea_updates: [{ id, status: "received" }] }), T0 + 4000, new Date(T0 + 4000));
    expect((await store.list({ limit: 5 }))[0]).toMatchObject({ status: "accepted", planiaKey: "FIL-60" });
    expect(await deleteIdea(store, id)).toEqual({ ok: false, error: "not_deletable" });
  });

  it("prunes expired rate-limit rows and keeps live ones", async () => {
    await hitRateLimit(db, "sync:203.0.113.7", SYNC_RATE_LIMIT, T0 - 25 * HOUR);
    await hitRateLimit(db, "sync:198.51.100.2", SYNC_RATE_LIMIT, T0 - 60_000);
    await applySnapshot(db, snapshot(), T0, new Date(T0));
    const keys = (await db.select({ key: rateLimit.key }).from(rateLimit)).map((r) => r.key).sort();
    expect(keys).toEqual(["stat:syncs", "sync:198.51.100.2"]);
  });

  it("notes a schema mismatch without touching the snapshot", async () => {
    await applySnapshot(db, snapshot(), T0, new Date(T0));
    await recordSchemaMismatch(db, 2);
    await recordSchemaMismatch(db, "dos");
    const [state] = await db.select().from(syncState);
    expect(state).toMatchObject({ lastOk: false, schemaVersion: -1, lastRequestTs: String(T0), syncCount: 1 });
    expect(await db.$count(projects)).toBe(2);
  });
});

describe("ideas store on Postgres", () => {
  it("checks the project, lists newest first and filters by project", async () => {
    await applySnapshot(db, snapshot(), T0, new Date(T0));
    const store = dbIdeaStore(db);
    expect(await addIdea(store, { project: "nope", text: "x", source: "mcp" })).toEqual({ ok: false, error: "unknown_project" });
    await addIdea(store, { project: "filo", text: "uno", source: "screen" });
    await addIdea(store, { project: "mic", text: "dos", source: "mcp" });
    expect((await store.list({ limit: 10 })).map((i) => i.text).sort()).toEqual(["dos", "uno"]);
    expect((await store.list({ project: "mic", limit: 10 })).map((i) => i.text)).toEqual(["dos"]);
  });

  it("stops at 20 a day, does not refund on delete, and opens a new window after 24 h", async () => {
    await applySnapshot(db, snapshot(), T0, new Date(T0));
    const store = dbIdeaStore(db);
    let last;
    for (let i = 0; i < IDEAS_PER_DAY; i++) {
      last = await addIdea(store, { project: "filo", text: `idea ${i}`, source: "screen" }, new Date(T0 + i));
      expect(last.ok).toBe(true);
    }
    if (!last?.ok) throw new Error("expected an idea");
    expect(await deleteIdea(store, last.idea.id)).toEqual({ ok: true });
    const refused = await addIdea(store, { project: "filo", text: "otra", source: "mcp" }, new Date(T0 + HOUR));
    expect(refused).toEqual({ ok: false, error: "daily_limit", retryAfterS: 23 * 3600 });
    expect((await addIdea(store, { project: "filo", text: "mañana", source: "mcp" }, new Date(T0 + 24 * HOUR))).ok).toBe(true);
  });
});

describe("rate limiter on Postgres", () => {
  it("counts in a fixed window and starts a new one after it", async () => {
    const rule = { limit: 2, windowMs: 60_000 };
    expect(await hitRateLimit(db, "mcp:a", rule, T0)).toEqual({ ok: true });
    expect(await hitRateLimit(db, "mcp:a", rule, T0 + 1000)).toEqual({ ok: true });
    expect(await hitRateLimit(db, "mcp:a", rule, T0 + 15_000)).toEqual({ ok: false, retryAfterS: 45 });
    expect(await hitRateLimit(db, "mcp:b", rule, T0 + 15_000)).toEqual({ ok: true });
    expect(await hitRateLimit(db, "mcp:a", rule, T0 + 60_000)).toEqual({ ok: true });
  });
});

describe("usage on Postgres", () => {
  it("reports syncs, ideas used, refused requests and row counts", async () => {
    await applySnapshot(db, snapshot(), T0 - 2000, new Date(T0 - 2000));
    await applySnapshot(db, snapshot(), T0 - 1000, new Date(T0 - 1000));
    const store = dbIdeaStore(db);
    await addIdea(store, { project: "filo", text: "una", source: "screen" }, new Date(T0 - 500));
    for (let i = 0; i < SYNC_RATE_LIMIT.limit + 3; i++) await hitRateLimit(db, "sync:203.0.113.7", SYNC_RATE_LIMIT, T0 - 100);
    // An old window that went over doesn't count any more.
    await db.insert(rateLimit).values({ id: "old", key: "mcp:198.51.100.2", count: 500, lastRequest: T0 - 2 * 60_000 });

    const u = await getUsage(db, new Date(T0));
    expect(u).toMatchObject({
      syncCount: 2,
      lastOk: true,
      syncsLastDay: 2,
      ideasUsed: 1,
      ideasLimit: 20,
      ideasResetAt: new Date(T0 - 500 + 24 * HOUR),
      hits: [
        { door: "sync", rejected: 3 },
        { door: "mcp", rejected: 0 },
        { door: "ideas", rejected: 0 },
      ],
    });
    const rows = Object.fromEntries(u.rows.map((r) => [r.table, r.count]));
    expect(rows).toMatchObject({ projects: 2, ideas: 1, activity: 0, sync_state: 1, rate_limit: 4, user: 0 });
    expect(u.dbBytes).toBeGreaterThan(0);
    expect(await db.$count(rateLimit)).toBe(4);
  });

  it("is all zeros on an empty database", async () => {
    const u = await getUsage(db, new Date(T0));
    expect(u).toMatchObject({ syncCount: 0, lastSyncAt: null, syncsLastDay: 0, ideasUsed: 0, ideasResetAt: null });
    expect(u.hits.every((h) => h.rejected === 0)).toBe(true);
  });
});

describe("estimateHeadroom", () => {
  it("projects a month from the last day", () => {
    // Heartbeat every 5 min = 288 syncs a day: Neon never sleeps.
    const [vercel, storage, compute] = estimateHeadroom({ syncsLastDay: 288, dbBytes: 50 * 1024 ** 2 });
    expect(vercel).toMatchObject({ used: 288 * 30, limit: 1_000_000 });
    expect(storage).toMatchObject({ used: 50 * 1024 ** 2, limit: 1024 ** 3 });
    expect(compute).toMatchObject({ used: 180, limit: 100 });
    expect(estimateHeadroom({ syncsLastDay: 12, dbBytes: 0 })[2].used).toBe(7.5);
  });
});
