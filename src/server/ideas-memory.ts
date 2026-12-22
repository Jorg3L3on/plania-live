/**
 * In-memory stand-ins for Neon, for tests: the ideas inbox (`IdeaStore`) and a /api/sync store
 * that applies snapshots with the same rules as `apply-snapshot.ts` (shared from `ideas.ts`).
 */
import { randomUUID } from "node:crypto";
import { SCHEMA_VERSION, type LightSnapshot, type SyncResponse } from "@/contract/light-contract";
import {
  IDEAS_DAY_MS,
  IDEAS_PER_DAY,
  STATUS_FOR_UPDATE,
  UPDATE_ALLOWED_FROM,
  type IdeaRow,
  type IdeaStore,
} from "./ideas";
import { nextBeatAt } from "@/lib/freshness";
import type { ApplyOutcome, SyncRouteDeps } from "./sync-route";

export type MemoryIdeaStore = IdeaStore & { rows: IdeaRow[]; projects: Set<string> };

export function memoryIdeaStore(opts: { projects?: string[]; clock?: () => Date } = {}): MemoryIdeaStore {
  const rows: IdeaRow[] = [];
  const projects = new Set(opts.projects ?? []);
  const clock = opts.clock ?? (() => new Date());
  // Same fixed window as `hitRateLimit`.
  let window = { start: 0, count: 0 };
  return {
    rows,
    projects,
    projectExists: async (slug) => projects.has(slug),
    async hitDailyLimit(now) {
      const t = now.getTime();
      window = t - window.start >= IDEAS_DAY_MS ? { start: t, count: 1 } : { ...window, count: window.count + 1 };
      if (window.count <= IDEAS_PER_DAY) return { ok: true };
      return { ok: false, retryAfterS: Math.max(1, Math.ceil((window.start + IDEAS_DAY_MS - t) / 1000)) };
    },
    async insert(idea) {
      const at = clock();
      const row: IdeaRow = { id: randomUUID(), ...idea, status: "pending", planiaKey: null, createdAt: at, updatedAt: at };
      rows.push(row);
      return row;
    },
    list: async (q) =>
      rows
        .filter((r) => !q.project || r.projectSlug === q.project)
        .sort((a, b) => b.createdAt.getTime() - a.createdAt.getTime())
        .slice(0, q.limit),
    async deletePending(id) {
      const i = rows.findIndex((r) => r.id === id && r.status === "pending");
      if (i < 0) return false;
      rows.splice(i, 1);
      return true;
    },
  };
}

/** The parts of `SyncRouteDeps` that touch storage, over a memory idea store. */
export function memorySyncStore(store: MemoryIdeaStore, clock: () => Date = () => new Date()) {
  let lastAccepted: number | null = null;
  const state = { lastSyncAt: null as Date | null, nextBeatBy: null as Date | null, schemaVersion: null as unknown };
  const deps: Pick<SyncRouteDeps, "claimRequestTs" | "recordSchemaMismatch" | "applySnapshot"> = {
    // Same rule as `claimRequestTs` in apply-snapshot.ts: only a newer timestamp wins.
    async claimRequestTs(ts) {
      if (lastAccepted !== null && ts <= lastAccepted) return null;
      lastAccepted = ts;
      return { lastOk: state.lastSyncAt !== null, schemaVersion: null, counts: null, waiting: 0 };
    },
    async recordSchemaMismatch(version) {
      state.schemaVersion = version;
    },
    async applySnapshot(snap: LightSnapshot): Promise<ApplyOutcome> {
      const now = clock();
      state.lastSyncAt = now;
      state.nextBeatBy = nextBeatAt(snap, now);
      state.schemaVersion = snap.schema_version;
      store.projects.clear();
      for (const p of snap.projects) store.projects.add(p.slug);
      for (const u of snap.idea_updates) {
        const row = store.rows.find((r) => r.id === u.id);
        if (!row || !UPDATE_ALLOWED_FROM[u.status].includes(row.status)) continue;
        row.status = STATUS_FOR_UPDATE[u.status];
        row.planiaKey = u.status === "accepted" ? u.plania_key : null;
        row.updatedAt = now;
      }
      const pending = store.rows
        .filter((r) => r.status === "pending")
        .sort((a, b) => a.createdAt.getTime() - b.createdAt.getTime())
        .map((r) => ({
          id: r.id,
          project_slug: r.projectSlug,
          text: r.text,
          source: r.source,
          created_at: r.createdAt.toISOString(),
        }));
      const response: SyncResponse = { ok: true, schema_version: SCHEMA_VERSION, pending_ideas: pending, pending_answers: [], wanted_photos: [] };
      return { response, fastPath: false, push: null };
    },
  };
  return { deps, state };
}
