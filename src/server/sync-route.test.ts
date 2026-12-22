/**
 * /api/sync against Postgres (PGlite) with the real bindings: the replay claim, the size limits, secret rotation,
 * the heartbeat fast path, the push decision, and that no refused request ever echoes a value (response body or
 * audit row).
 */
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { RAIL_COLUMNS, type LightSnapshot } from "@/contract/light-contract";
import type { Db } from "@/db";
import { activity, auditLog, projects, syncBeat, syncState } from "@/db/schema";
import { createTestDb } from "@/db/test-db";
import { applySnapshot, beatBucket, claimRequestTs, recordSchemaMismatch, recordSyncRejected } from "./apply-snapshot";
import { getAudit } from "./audit";
import { sign, SIGNATURE_HEADER, TIMESTAMP_HEADER } from "./signature";
import { createSyncRoute, MAX_BODY_BYTES, type AfterSync, type SyncRouteDeps } from "./sync-route";

const SECRET = "s".repeat(64);
const NEXT_SECRET = "n".repeat(64);
const T0 = Date.parse("2026-12-14T12:00:00.000Z");
const CANARY = "CANARY7q";

type TeToca = LightSnapshot["projects"][number]["data"]["te_toca"];

function project(slug: string, title = slug.toUpperCase(), teToca: TeToca = { count: 0, items: [] }) {
  const at = new Date(T0).toISOString();
  return {
    slug,
    title,
    headline: "",
    paused: false,
    changed_at: at,
    data: {
      initiatives: [],
      ideas: [],
      running: [],
      te_toca: teToca,
      rail: {
        columns: Object.fromEntries(RAIL_COLUMNS.map((c) => [c, { count: 0, in_progress: false }])) as never,
        next_key: null,
        paused: false,
      },
    },
  };
}

function snapshot(over: Partial<LightSnapshot> = {}): LightSnapshot {
  const at = new Date(T0).toISOString();
  return {
    schema_version: 4,
    plania_version: "0.9.0",
    heartbeat: false,
    sent_at: at,
    next_beat_by: at,
    totals: { in_review: 0, open: 1, done: 0 },
    headline: { primary: "Nadie trabaja ahora.", waiting: "" },
    projects: [project("filo"), project("mic")],
    activity: [],
    idea_updates: [],
    answer_updates: [],
    ...over,
  };
}

let db: Db;
let close: () => Promise<void>;
let clock: number;
let after: AfterSync[];

beforeEach(async () => {
  ({ db, close } = await createTestDb());
  clock = T0;
  after = [];
});
afterEach(async () => {
  await close();
});

function route(over: Partial<SyncRouteDeps> = {}) {
  return createSyncRoute({
    secret: SECRET,
    rateLimit: async () => ({ ok: true }),
    claimRequestTs: (ts) => claimRequestTs(db, ts),
    recordSchemaMismatch: (v) => recordSchemaMismatch(db, v),
    applySnapshot: (s, ts, prev) => applySnapshot(db, s, ts, new Date(clock), prev),
    recordRejected: (kind, detail) => recordSyncRejected(db, kind, detail, new Date(clock)),
    afterStored: (info) => after.push(info),
    now: () => clock,
    ...over,
  });
}

function signed(raw: string, opts: { ts?: string; secret?: string; headers?: Record<string, string> } = {}) {
  const ts = opts.ts ?? String(clock);
  return new Request("http://localhost/api/sync", {
    method: "POST",
    headers: {
      "content-type": "application/json",
      [TIMESTAMP_HEADER]: ts,
      [SIGNATURE_HEADER]: sign(opts.secret ?? SECRET, ts, raw),
      ...opts.headers,
    },
    body: raw,
  });
}

async function send(r: (req: Request) => Promise<Response>, req: Request) {
  const res = await r(req);
  return { status: res.status, text: await res.text() };
}

describe("replay claim", () => {
  it("lets exactly one of two concurrent requests with the same timestamp through", async () => {
    const r = route();
    const raw = JSON.stringify(snapshot());
    const results = await Promise.all([send(r, signed(raw)), send(r, signed(raw))]);
    expect(results.map((x) => x.status).sort()).toEqual([200, 401]);
    expect(results.find((x) => x.status === 401)?.text).toBe('{"ok":false,"error":"replay"}');
    const [state] = await db.select().from(syncState);
    expect(state.syncCount).toBe(1);
  });

  it("claims only a strictly newer timestamp, compared as a number", async () => {
    const claims = await Promise.all([claimRequestTs(db, T0), claimRequestTs(db, T0)]);
    expect(claims.filter(Boolean)).toHaveLength(1);
    expect(await claimRequestTs(db, T0 - 1)).toBeNull();
    expect(await claimRequestTs(db, T0 + 1)).not.toBeNull();
    // 13 digits either way; a text comparison and a number comparison agree, but only the number is used.
    expect(await claimRequestTs(db, 999_999_999_999_9)).not.toBeNull();
  });

  it("refuses a replay after an accepted request and never moves the guard backwards", async () => {
    const r = route();
    const raw = JSON.stringify(snapshot());
    expect((await send(r, signed(raw))).status).toBe(200);
    expect((await send(r, signed(raw))).status).toBe(401);
    clock += 1000;
    expect((await send(r, signed(raw))).status).toBe(200);
    // A direct apply with an older time keeps the newer guard.
    await applySnapshot(db, snapshot(), T0 - 5000, new Date(clock));
    const [state] = await db.select().from(syncState);
    expect(state.lastRequestTs).toBe(String(T0 + 1000));
  });
});

describe("size limits", () => {
  it("refuses a declared content-length over the limit before reading", async () => {
    const res = await send(route(), signed("{}", { headers: { "content-length": String(MAX_BODY_BYTES + 1) } }));
    expect(res).toEqual({ status: 413, text: '{"ok":false,"error":"too_large"}' });
  });

  it("counts bytes, not UTF-16 units, on what is actually read", async () => {
    // 500,001 characters, 1,000,002 bytes.
    const raw = "é".repeat(500_001);
    const res = await send(route(), signed(raw));
    expect(res.status).toBe(413);
  });
});

describe("secret rotation", () => {
  it("accepts the next secret while rotating and refuses it otherwise", async () => {
    const raw = JSON.stringify(snapshot());
    expect((await send(route(), signed(raw, { secret: NEXT_SECRET }))).status).toBe(401);
    expect((await send(route({ secretNext: NEXT_SECRET }), signed(raw, { secret: NEXT_SECRET }))).status).toBe(200);
  });
});

describe("heartbeat fast path", () => {
  it("leaves projects and activity untouched on a heartbeat over the same shape; the full path replaces them", async () => {
    const at = new Date(T0).toISOString();
    await applySnapshot(db, snapshot({ activity: [{ project_slug: "filo", at, kind: "pr", line: "PR #3" }] }), T0, new Date(T0));
    const projectsBefore = await db.select().from(projects);

    const beat = snapshot({ heartbeat: true, projects: [project("filo", "Renombrado"), project("mic")], activity: [] });
    const fast = await applySnapshot(db, beat, T0 + 1000, new Date(T0 + 1000));
    expect(fast.fastPath).toBe(true);
    expect(await db.select().from(projects)).toEqual(projectsBefore);
    expect(await db.$count(activity)).toBe(1);
    let [state] = await db.select().from(syncState);
    expect(state).toMatchObject({ syncCount: 2, lastSyncAt: new Date(T0 + 1000), counts: { projects: 2, activity: 1 } });

    // Another number of projects: the heartbeat takes the full path.
    const shape = await applySnapshot(db, snapshot({ heartbeat: true, projects: [project("filo", "Renombrado")] }), T0 + 2000, new Date(T0 + 2000));
    expect(shape.fastPath).toBe(false);
    expect((await db.select().from(projects)).map((p) => [p.slug, p.title])).toEqual([["filo", "Renombrado"]]);
    expect(await db.$count(activity)).toBe(0);
    [state] = await db.select().from(syncState);
    expect(state).toMatchObject({ syncCount: 3, counts: { projects: 1, activity: 0 } });
  });

  it("takes the full path after a schema mismatch or for a non-heartbeat", async () => {
    await applySnapshot(db, snapshot(), T0, new Date(T0));
    await recordSchemaMismatch(db, 2);
    expect((await applySnapshot(db, snapshot({ heartbeat: true }), T0 + 1000, new Date(T0 + 1000))).fastPath).toBe(false);
    expect((await applySnapshot(db, snapshot({ heartbeat: true }), T0 + 2000, new Date(T0 + 2000))).fastPath).toBe(true);
    expect((await applySnapshot(db, snapshot(), T0 + 3000, new Date(T0 + 3000))).fastPath).toBe(false);
  });

  it("still applies idea updates and hands back pending ideas on the fast path", async () => {
    await applySnapshot(db, snapshot(), T0, new Date(T0));
    const res = await applySnapshot(db, snapshot({ heartbeat: true }), T0 + 1000, new Date(T0 + 1000));
    expect(res).toMatchObject({ fastPath: true, response: { ok: true, schema_version: 4, pending_ideas: [] } });
  });
});

describe("waiting push", () => {
  const q = (title: string) => ({ kind: "question" as const, title, column: RAIL_COLUMNS[0], key: null, since: null, about: null, card: null });

  it("asks for a push only when the total rises, naming the first new item, and stores the total", async () => {
    const first = await applySnapshot(
      db,
      snapshot({ projects: [project("filo", "Filo", { count: 1, items: [q("¿EPUB?")] }), project("mic")] }),
      T0,
      new Date(T0),
    );
    expect(first.push).toEqual({ count: 1, item: { projectSlug: "filo", projectTitle: "Filo", kind: "question", title: "¿EPUB?", about: null } });

    const same = await applySnapshot(
      db,
      snapshot({ projects: [project("filo", "Filo", { count: 1, items: [q("¿EPUB?")] }), project("mic")] }),
      T0 + 1000,
      new Date(T0 + 1000),
    );
    expect(same.push).toBeNull();

    const more = await applySnapshot(
      db,
      snapshot({ projects: [project("filo", "Filo", { count: 2, items: [q("¿EPUB?"), q("¿PDF?")] }), project("mic")] }),
      T0 + 2000,
      new Date(T0 + 2000),
    );
    expect(more.push?.item?.title).toBe("¿PDF?");
    expect((await db.select().from(syncState))[0].waiting).toBe(2);

    const fewer = await applySnapshot(db, snapshot(), T0 + 3000, new Date(T0 + 3000));
    expect(fewer.push).toBeNull();
    expect((await db.select().from(syncState))[0].waiting).toBe(0);
  });

  it("hands the push and the cache expiry to the route's callback", async () => {
    const raw = JSON.stringify(
      snapshot({
        projects: [project("filo", "Filo", { count: 1, items: [q("¿EPUB?")] })],
        idea_updates: [{ id: "00000000-0000-4000-8000-000000000000", status: "received" }],
        answer_updates: [],
      }),
    );
    const res = await send(route(), signed(raw));
    expect(res.status).toBe(200);
    // Exactly the contract's response body.
    expect(Object.keys(JSON.parse(res.text)).sort()).toEqual(["ok", "pending_answers", "pending_ideas", "schema_version", "wanted_photos"]);
    expect(after).toEqual([{ snapshot: true, ideasChanged: true, answersChanged: false, push: { count: 1, item: expect.objectContaining({ title: "¿EPUB?" }) } }]);
  });
});

describe("sync beat", () => {
  it("counts stored and refused requests per 5-minute bucket and prunes rows older than 48 h", async () => {
    await db.insert(syncBeat).values({ bucket: new Date(T0 - 49 * 3_600_000), syncs: 3, rejected: 0 });
    const r = route();
    await send(r, signed(JSON.stringify(snapshot())));
    await send(r, signed("{}", { secret: "wrong" }));
    const rows = await db.select().from(syncBeat);
    expect(rows).toEqual([{ bucket: beatBucket(new Date(T0)), syncs: 1, rejected: 1 }]);
  });

  it("writes no audit row for a rate-limited request", async () => {
    const res = await send(route({ rateLimit: async () => ({ ok: false, retryAfterS: 3 }) }), signed("{}"));
    expect(res.status).toBe(429);
    expect(await db.$count(auditLog)).toBe(0);
    expect(await db.$count(syncBeat)).toBe(0);
  });
});

describe("error paths never echo a value", () => {
  async function expectClean(res: { status: number; text: string }, status: number, error: string) {
    expect(res.status).toBe(status);
    expect(JSON.parse(res.text).error).toBe(error);
    expect(res.text).not.toContain(CANARY);
    for (const row of await getAudit(db, 500)) expect(row.detail ?? "").not.toContain(CANARY);
  }

  const canarySnapshot = () =>
    JSON.stringify({
      ...snapshot(),
      plania_version: CANARY,
      headline: { primary: CANARY, waiting: CANARY },
      projects: [{ ...project("filo", CANARY), slug: `${CANARY}-UPPER`, [CANARY]: CANARY }],
      [CANARY]: CANARY,
    });

  it("not_configured, rate_limited, too_large", async () => {
    const raw = canarySnapshot();
    await expectClean(await send(route({ secret: undefined }), signed(raw)), 503, "not_configured");
    await expectClean(await send(route({ rateLimit: async () => ({ ok: false, retryAfterS: 1 }) }), signed(raw)), 429, "rate_limited");
    await expectClean(
      await send(route(), signed(raw, { headers: { "content-length": String(MAX_BODY_BYTES + 1) } })),
      413,
      "too_large",
    );
    await expectClean(await send(route(), signed(CANARY.repeat(200_000))), 413, "too_large");
  });

  it("missing, bad_timestamp, skew, bad_signature", async () => {
    const raw = canarySnapshot();
    const noSig = new Request("http://localhost/api/sync", { method: "POST", headers: { [TIMESTAMP_HEADER]: String(T0) }, body: raw });
    await expectClean(await send(route(), noSig), 401, "missing");
    await expectClean(await send(route(), signed(raw, { ts: CANARY })), 401, "bad_timestamp");
    await expectClean(await send(route(), signed(raw, { ts: String(T0 - 10 * 60_000) })), 401, "skew");
    await expectClean(
      await send(route(), signed(raw, { headers: { [SIGNATURE_HEADER]: CANARY } })),
      401,
      "bad_signature",
    );
  });

  it("replay, bad_json, schema_version_mismatch, contract, storage_unavailable", async () => {
    const r = route();
    const ok = JSON.stringify(snapshot());
    expect((await send(r, signed(ok))).status).toBe(200);
    await expectClean(await send(r, signed(canarySnapshot())), 401, "replay");

    clock += 1000;
    await expectClean(await send(r, signed(`{"${CANARY}": "${CANARY}"`)), 400, "bad_json");

    clock += 1000;
    const otherVersion = JSON.stringify({ ...JSON.parse(canarySnapshot()), schema_version: CANARY });
    await expectClean(await send(r, signed(otherVersion)), 409, "schema_version_mismatch");

    clock += 1000;
    const contract = await send(r, signed(canarySnapshot()));
    await expectClean(contract, 422, "contract");
    expect(JSON.parse(contract.text).fields).toContain("projects.0.slug");

    clock += 1000;
    const failing = route({
      applySnapshot: async () => {
        throw new Error(`duplicate key: Key (slug)=(${CANARY})`);
      },
    });
    await expectClean(await send(failing, signed(ok)), 503, "storage_unavailable");

    const kinds = (await getAudit(db, 50)).map((a) => [a.kind, a.detail]);
    expect(kinds).toEqual(
      expect.arrayContaining([
        ["sync_rejected", "replay"],
        ["sync_rejected", "bad_json"],
        ["sync_schema_mismatch", "schema_version_mismatch"],
        ["sync_rejected", expect.stringMatching(/^contract .*projects\.0\.slug/)],
        ["sync_rejected", "storage_unavailable"],
      ]),
    );
  });
});
