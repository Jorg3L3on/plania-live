/** Fixture rows shaped like what /api/sync stores, for the MCP tool tests. */
import type { ProjectData } from "@/contract/light-contract";
import { projectDataSchema } from "@/contract/light-contract";
import type { activity, projects, syncState } from "@/db/schema";
import type { ActivityQuery, McpReader } from "./tools";

type SyncStateRow = typeof syncState.$inferSelect;
type ProjectRow = typeof projects.$inferSelect;
type ActivityRow = typeof activity.$inferSelect;

export const FIXTURE_NOW = new Date("2026-12-14T12:00:00.000Z");

const emptyRail = {
  idea: { count: 0, in_progress: false },
  research: { count: 0, in_progress: false },
  design: { count: 0, in_progress: false },
  plan: { count: 0, in_progress: false },
  list: { count: 0, in_progress: false },
  build: { count: 0, in_progress: false },
  review: { count: 0, in_progress: false },
};

const filData: ProjectData = projectDataSchema.parse({
  initiatives: [
    {
      key: "FIL-57",
      title: "Exportar a PDF",
      status: "in_review",
      next_action: "Revisar el PR",
      pr: { number: 42, state: "open", url: "https://github.com/acme/filo/pull/42" },
      updated_at: "2026-12-14T11:40:00.000Z",
    },
    {
      key: "FIL-58",
      title: "Modo oscuro",
      status: "building",
      next_action: null,
      pr: { number: 43, state: "merged", url: "https://github.com/acme/filo/pull/43" },
      updated_at: "2026-12-14T10:00:00.000Z",
    },
  ],
  ideas: [
    { key: "FIL-60", title: "Atajos de teclado", stage: "idea", from_light: true, updated_at: "2026-12-13T09:00:00.000Z" },
    { key: "FIL-61", title: "Plantillas", stage: "design", from_light: false, updated_at: "2026-12-13T10:00:00.000Z" },
  ],
  running: [{ agent: "Builder", role: "build", task_key: "FIL-58", since: "2026-12-14T11:00:00.000Z" }],
  te_toca: { count: 1, items: [{ kind: "question", title: "¿PDF A4 o carta?", column: "build", key: "FIL-I3", since: "2026-12-15T10:00:00.000Z", about: "Exportar a PDF", card: { id: "00000000-0000-8000-8000-000000000001", rev: "00000000-0000-8000-8000-000000000002", body: "SOLO EN PANTALLA", options: [], actions: ["approve"], effect: "accept", hold: null, changed: [], assumed: [], findings: [], rounds: [], round: null, photos: [] } }] },
  rail: { columns: { ...emptyRail, build: { count: 1, in_progress: true } }, next_key: "FIL-58", paused: false },
});

const micData: ProjectData = projectDataSchema.parse({
  initiatives: [],
  ideas: [],
  running: [{ agent: "Researcher", role: "research", task_key: "MIC-12", since: "2026-12-14T10:30:00.000Z" }],
  te_toca: { count: 0, items: [] },
  rail: { columns: emptyRail, next_key: null, paused: true },
});

export const fixtureState: SyncStateRow = {
  id: 1,
  lastSyncAt: new Date("2026-12-14T11:55:00.000Z"),
  // An idle beat: the next sync promised 15 minutes later.
  nextBeatBy: new Date("2026-12-14T12:10:00.000Z"),
  lastRequestTs: "1797249300000",
  lastOk: true,
  planiaVersion: "0.9.0",
  schemaVersion: 4,
  totals: { in_review: 1, open: 2, done: 7 },
  headline: { primary: "Filo espera tu respuesta", waiting: "1 pregunta" },
  counts: { projects: 2, activity: 3 },
  syncCount: 42,
  waiting: 1,
};

export const fixtureProjects: ProjectRow[] = [
  {
    slug: "filo",
    title: "Filo",
    headline: "Exportar a PDF en revisión",
    paused: false,
    changedAt: new Date("2026-12-14T11:40:00.000Z"),
    data: filData,
    snapshotAt: new Date("2026-12-14T11:55:00.000Z"),
  },
  {
    slug: "mic",
    title: "Mic",
    headline: "En pausa",
    paused: false,
    changedAt: new Date("2026-12-12T08:00:00.000Z"),
    data: micData,
    snapshotAt: new Date("2026-12-14T11:55:00.000Z"),
  },
];

export const fixtureActivity: ActivityRow[] = [
  { id: 3, projectSlug: "filo", at: new Date("2026-12-14T11:40:00.000Z"), kind: "pr", line: "FIL-57: PR #42 abierto" },
  { id: 2, projectSlug: "mic", at: new Date("2026-12-13T18:00:00.000Z"), kind: "pause", line: "Mic en pausa" },
  { id: 1, projectSlug: "filo", at: new Date("2026-12-12T09:00:00.000Z"), kind: "idea", line: "FIL-60 llegó de Plania Light" },
];

/** In-memory reader with the same filtering the SQL does. */
export function fixtureReader(state: SyncStateRow | null = fixtureState): McpReader {
  return {
    state: async () => state,
    home: async () => ({ state, projects: fixtureProjects }),
    project: async (slug) => ({ state, project: fixtureProjects.find((p) => p.slug === slug) ?? null }),
    activity: async (q: ActivityQuery) => ({
      state,
      rows: fixtureActivity
        .filter((a) => (!q.project || a.projectSlug === q.project) && (!q.since || a.at >= q.since) && (!q.until || a.at <= q.until))
        .slice(0, q.limit),
    }),
  };
}
