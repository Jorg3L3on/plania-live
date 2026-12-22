/**
 * The ideas round trip through the /api/sync pipeline with signed requests, over the in-memory
 * store: an idea left on the screen or via MCP goes out in `pending_ideas` until Plania says
 * `received`, and the screen then follows what Plania reports.
 */
import { describe, expect, it } from "vitest";
import { RAIL_COLUMNS, syncResponseSchema, type LightSnapshot } from "@/contract/light-contract";
import { addIdea, deleteIdea, ideaStateLabel } from "./ideas";
import { memoryIdeaStore, memorySyncStore } from "./ideas-memory";
import { sign, SIGNATURE_HEADER, TIMESTAMP_HEADER } from "./signature";
import { createSyncRoute } from "./sync-route";

const SECRET = "plania-light-test-secret";
const T0 = Date.parse("2026-12-14T12:00:00.000Z");

function snapshot(ideaUpdates: LightSnapshot["idea_updates"] = []): LightSnapshot {
  const at = new Date(T0).toISOString();
  return {
    schema_version: 4,
    plania_version: "0.9.0",
    heartbeat: ideaUpdates.length === 0,
    sent_at: at,
    next_beat_by: at,
    totals: { in_review: 0, open: 1, done: 0 },
    headline: { primary: "Nadie trabaja ahora.", waiting: "" },
    projects: [
      {
        slug: "filo",
        title: "Filo",
        headline: "",
        paused: false,
        changed_at: at,
        data: {
          initiatives: [],
          ideas: [],
          running: [],
          te_toca: { count: 0, items: [] },
          rail: {
            columns: Object.fromEntries(RAIL_COLUMNS.map((c) => [c, { count: 0, in_progress: false }])) as never,
            next_key: null,
            paused: false,
          },
        },
      },
    ],
    activity: [],
    idea_updates: ideaUpdates,
    answer_updates: [],
  };
}

function setup() {
  let clock = T0;
  const ideas = memoryIdeaStore({ clock: () => new Date(clock) });
  const sync = memorySyncStore(ideas, () => new Date(clock));
  const route = createSyncRoute({
    secret: SECRET,
    rateLimit: async () => ({ ok: true }),
    now: () => clock,
    ...sync.deps,
  });
  /** Plania local: one signed POST, a second later than the previous one. */
  async function push(body: unknown, opts: { secret?: string } = {}) {
    clock += 1000;
    const raw = JSON.stringify(body);
    const ts = String(clock);
    const res = await route(
      new Request("http://localhost/api/sync", {
        method: "POST",
        headers: {
          "content-type": "application/json",
          [TIMESTAMP_HEADER]: ts,
          [SIGNATURE_HEADER]: sign(opts.secret ?? SECRET, ts, raw),
        },
        body: raw,
      }),
    );
    return { status: res.status, body: await res.json() };
  }
  const stateOf = (id: string) => {
    const row = ideas.rows.find((r) => r.id === id);
    return row ? ideaStateLabel(row) : null;
  };
  return { ideas, push, stateOf, now: () => new Date(clock) };
}

describe("ideas through /api/sync", () => {
  it("hands a new idea back until Plania says received, then follows accepted and discarded", async () => {
    const { ideas, push, stateOf, now } = setup();

    // First sync: Light learns which projects exist.
    expect((await push(snapshot())).body.pending_ideas).toEqual([]);

    const a = await addIdea(ideas, { project: "filo", text: "  Exportar a EPUB ", source: "screen" }, now());
    const b = await addIdea(ideas, { project: "filo", text: "Atajos de teclado", source: "mcp" }, now());
    if (!a.ok || !b.ok) throw new Error("setup");
    expect(stateOf(a.idea.id)).toBe("esperando tu toque");

    // Picked up, but the response could be lost: it keeps coming back until acknowledged.
    for (let i = 0; i < 2; i++) {
      const res = await push(snapshot());
      expect(res.status).toBe(200);
      expect(syncResponseSchema.parse(res.body).pending_ideas).toEqual([
        { id: a.idea.id, project_slug: "filo", text: "Exportar a EPUB", source: "screen", created_at: a.idea.createdAt.toISOString() },
        { id: b.idea.id, project_slug: "filo", text: "Atajos de teclado", source: "mcp", created_at: b.idea.createdAt.toISOString() },
      ]);
    }

    // Plania acknowledges A: it stops coming back and can no longer be deleted.
    const received = await push(snapshot([{ id: a.idea.id, status: "received" }]));
    expect(received.body.pending_ideas.map((i: { id: string }) => i.id)).toEqual([b.idea.id]);
    expect(ideas.rows.find((r) => r.id === a.idea.id)?.status).toBe("delivered");
    expect(stateOf(a.idea.id)).toBe("esperando tu toque");
    expect(await deleteIdea(ideas, a.idea.id)).toEqual({ ok: false, error: "not_deletable" });

    // The owner gives A shape in Plania; B is received and discarded in the same push.
    const done = await push(
      snapshot([
        { id: a.idea.id, status: "accepted", plania_key: "FIL-60" },
        { id: b.idea.id, status: "received" },
        { id: b.idea.id, status: "discarded" },
      ]),
    );
    expect(done.body.pending_ideas).toEqual([]);
    expect(stateOf(a.idea.id)).toBe("en Plania como FIL-60");
    expect(stateOf(b.idea.id)).toBe("descartada");

    // A late `received` never moves an idea backwards.
    await push(snapshot([{ id: a.idea.id, status: "received" }]));
    expect(stateOf(a.idea.id)).toBe("en Plania como FIL-60");
  });

  it("forgets a pending idea deleted before Plania picked it up", async () => {
    const { ideas, push, now } = setup();
    await push(snapshot());
    const r = await addIdea(ideas, { project: "filo", text: "Me arrepentí", source: "screen" }, now());
    if (!r.ok) throw new Error("setup");
    expect(await deleteIdea(ideas, r.idea.id)).toEqual({ ok: true });
    expect((await push(snapshot())).body.pending_ideas).toEqual([]);
    // An update for an idea Light no longer has is harmless.
    expect((await push(snapshot([{ id: r.idea.id, status: "received" }]))).status).toBe(200);
  });

  it("only accepts ideas for projects Plania sent", async () => {
    const { ideas, push, now } = setup();
    expect(await addIdea(ideas, { project: "filo", text: "Antes de la primera foto", source: "screen" }, now())).toMatchObject({
      ok: false,
      error: "unknown_project",
    });
    await push(snapshot());
    expect((await addIdea(ideas, { project: "filo", text: "Ahora sí", source: "screen" }, now())).ok).toBe(true);
  });

  it("rejects an unsigned or wrongly signed push without touching the ideas", async () => {
    const { ideas, push, now } = setup();
    await push(snapshot());
    const r = await addIdea(ideas, { project: "filo", text: "x", source: "screen" }, now());
    if (!r.ok) throw new Error("setup");
    const forged = await push(snapshot([{ id: r.idea.id, status: "discarded" }]), { secret: "wrong" });
    expect(forged).toEqual({ status: 401, body: { ok: false, error: "bad_signature" } });
    expect(ideas.rows[0].status).toBe("pending");
  });

  it("answers a database failure without echoing it", async () => {
    const route = createSyncRoute({
      secret: SECRET,
      rateLimit: async () => ({ ok: true }),
      claimRequestTs: async () => ({ lastOk: true, schemaVersion: 1, counts: null, waiting: 0 }),
      recordSchemaMismatch: async () => {},
      applySnapshot: async () => {
        throw new Error('duplicate key value violates unique constraint: Key (slug)=(filo-secreto)');
      },
      now: () => T0,
    });
    const raw = JSON.stringify(snapshot());
    const ts = String(T0);
    const res = await route(
      new Request("http://localhost/api/sync", {
        method: "POST",
        headers: { [TIMESTAMP_HEADER]: ts, [SIGNATURE_HEADER]: sign(SECRET, ts, raw) },
        body: raw,
      }),
    );
    expect(res.status).toBe(503);
    const text = await res.text();
    expect(JSON.parse(text)).toEqual({ ok: false, error: "storage_unavailable" });
    expect(text).not.toContain("filo");
  });
});
