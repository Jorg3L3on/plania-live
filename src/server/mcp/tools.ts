/**
 * The read-only MCP tools. Each tool only reads Light's own copy of Plania (Neon, written by
 * /api/sync) through an injected `McpReader`: nothing here writes or reaches Plania local.
 * Every response carries `snapshot_at`, the time of the last snapshot Plania sent.
 */
import type { McpServer } from "@modelcontextprotocol/server";
import { z } from "zod";
import { IDEA_STAGES, SCHEMA_VERSION } from "@/contract/light-contract";
import type { activity, projects, syncState } from "@/db/schema";
import { freshness, STALE_AFTER_MS } from "@/lib/freshness";

type SyncStateRow = typeof syncState.$inferSelect;
type ProjectRow = typeof projects.$inferSelect;
type ActivityRow = typeof activity.$inferSelect;

export type ActivityQuery = { project?: string; since?: Date; until?: Date; limit: number };

/** What the tools may read. The route binds it to `src/server/screen-data.ts`; tests to fixtures. */
export type McpReader = {
  state(): Promise<SyncStateRow | null>;
  home(): Promise<{ state: SyncStateRow | null; projects: ProjectRow[] }>;
  project(slug: string): Promise<{ state: SyncStateRow | null; project: ProjectRow | null }>;
  activity(q: ActivityQuery): Promise<{ state: SyncStateRow | null; rows: ActivityRow[] }>;
};

export const ACTIVITY_DEFAULT_LIMIT = 50;
export const ACTIVITY_MAX_LIMIT = 300;

const iso = (d: Date | null | undefined) => (d ? d.toISOString() : null);
const snapshotAt = (state: SyncStateRow | null) => iso(state?.lastSyncAt);

// ---------------------------------------------------------------------------
// Pure builders (tested against fixture rows)
// ---------------------------------------------------------------------------

export function listProjectsResult(state: SyncStateRow | null, rows: ProjectRow[]) {
  return {
    snapshot_at: snapshotAt(state),
    headline: state?.headline ?? null,
    totals: state?.totals ?? null,
    projects: rows.map((p) => ({
      slug: p.slug,
      title: p.title,
      headline: p.headline,
      paused: p.paused || p.data.rail.paused,
      te_toca: p.data.te_toca.count,
      running: p.data.running.length,
      changed_at: iso(p.changedAt),
      snapshot_at: iso(p.snapshotAt),
    })),
  };
}

export function getProjectResult(state: SyncStateRow | null, p: ProjectRow) {
  const { data } = p;
  const ideasByStage = Object.fromEntries(
    IDEA_STAGES.map((stage) => [
      stage,
      data.ideas
        .filter((i) => i.stage === stage)
        .map((i) => ({ key: i.key, title: i.title, from_light: i.from_light, updated_at: i.updated_at })),
    ]),
  );
  return {
    snapshot_at: snapshotAt(state),
    project: {
      slug: p.slug,
      title: p.title,
      headline: p.headline,
      paused: p.paused || data.rail.paused,
      changed_at: iso(p.changedAt),
      snapshot_at: iso(p.snapshotAt),
      next_key: data.rail.next_key,
      te_toca: data.te_toca,
      running: data.running,
      open_prs: data.initiatives
        .filter((i) => i.pr && (i.pr.state === "open" || i.pr.state === "draft"))
        .map((i) => ({ key: i.key, title: i.title, number: i.pr!.number, state: i.pr!.state, url: i.pr!.url })),
      initiatives: data.initiatives,
      ideas_by_stage: ideasByStage,
      rail: data.rail.columns,
    },
  };
}

export function whatsRunningResult(state: SyncStateRow | null, rows: ProjectRow[]) {
  const running = rows
    .flatMap((p) =>
      p.data.running.map((r) => ({
        project: p.slug,
        project_title: p.title,
        task_key: r.task_key,
        agent: r.agent,
        role: r.role,
        since: r.since,
      })),
    )
    .sort((a, b) => a.since.localeCompare(b.since));
  return { snapshot_at: snapshotAt(state), count: running.length, running };
}

export function recentActivityResult(state: SyncStateRow | null, rows: ActivityRow[], q: ActivityQuery) {
  return {
    snapshot_at: snapshotAt(state),
    filter: { project: q.project ?? null, since: iso(q.since), until: iso(q.until), limit: q.limit },
    count: rows.length,
    activity: rows.map((a) => ({ project: a.projectSlug, at: iso(a.at), kind: a.kind, line: a.line })),
  };
}

export function syncStatusResult(state: SyncStateRow | null, now: Date) {
  const f = freshness(state?.lastSyncAt, now);
  const schemaMatches = state?.schemaVersion == null || state.schemaVersion === SCHEMA_VERSION;
  return {
    snapshot_at: snapshotAt(state),
    last_heartbeat_at: snapshotAt(state),
    minutes_since: state?.lastSyncAt ? Math.floor(Math.max(0, now.getTime() - state.lastSyncAt.getTime()) / 60_000) : null,
    /** true when the last snapshot is younger than 10 minutes (Plania sends a heartbeat every 5). */
    current: f.kind === "fresh",
    stale_after_minutes: STALE_AFTER_MS / 60_000,
    last_ok: state?.lastOk ?? false,
    plania_version: state?.planiaVersion ?? null,
    schema_version: state?.schemaVersion ?? null,
    light_schema_version: SCHEMA_VERSION,
    schema_matches: schemaMatches,
    counts: state?.counts ?? null,
    note:
      f.kind === "never"
        ? "Plania local aún no ha enviado ninguna foto."
        : !schemaMatches
          ? "Plania habla otra versión del contrato: actualiza Plania Light."
          : f.kind === "stale"
            ? "Plania local lleva más de 10 minutos sin sincronizar: los datos pueden estar viejos."
            : "Light está al día con Plania local.",
  };
}

// ---------------------------------------------------------------------------
// Registration
// ---------------------------------------------------------------------------

const slugSchema = z
  .string()
  .regex(/^[a-z0-9][a-z0-9-]{0,62}$/)
  .describe("Slug del proyecto, como lo devuelve list_projects.");

const dateInput = z
  .union([z.iso.date(), z.iso.datetime({ offset: true })])
  .describe("Fecha (AAAA-MM-DD, UTC) o fecha y hora ISO 8601 con zona.");

const READ_ONLY = { readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: false } as const;

function json(result: object) {
  return {
    content: [{ type: "text" as const, text: JSON.stringify(result, null, 2) }],
    structuredContent: result as Record<string, unknown>,
  };
}

function toolError(message: string) {
  return { content: [{ type: "text" as const, text: message }], isError: true };
}

/** `until` given as a bare date means the whole of that day (UTC). */
function parseDate(value: string | undefined, endOfDay: boolean): Date | undefined {
  if (!value) return undefined;
  if (/^\d{4}-\d{2}-\d{2}$/.test(value)) return new Date(`${value}T${endOfDay ? "23:59:59.999" : "00:00:00.000"}Z`);
  return new Date(value);
}

export const READ_TOOL_NAMES = ["list_projects", "get_project", "whats_running", "recent_activity", "sync_status"] as const;

export function registerReadTools(server: McpServer, reader: McpReader, now: () => Date = () => new Date()) {
  server.registerTool(
    "list_projects",
    {
      title: "Proyectos de Plania",
      description:
        "Lista los proyectos de Plania (copia de solo lectura): titular, si está en pausa, cuántas cosas esperan al dueño (Te toca), agentes trabajando y hora de la última foto.",
      annotations: READ_ONLY,
    },
    async () => {
      const { state, projects } = await reader.home();
      return json(listProjectsResult(state, projects));
    },
  );

  server.registerTool(
    "get_project",
    {
      title: "Detalle de un proyecto",
      description:
        "Un proyecto de Plania: iniciativas, ideas por etapa, quién trabaja ahora, PRs abiertos y Te toca (lo que espera al dueño; se responde en Plania, no aquí).",
      inputSchema: z.object({ project: slugSchema }),
      annotations: READ_ONLY,
    },
    async ({ project }) => {
      const { state, project: row } = await reader.project(project);
      if (!row) return toolError(`No hay ningún proyecto «${project}» en la última foto. Usa list_projects para ver los slugs.`);
      return json(getProjectResult(state, row));
    },
  );

  server.registerTool(
    "whats_running",
    {
      title: "Qué está corriendo",
      description: "Qué agente trabaja en qué clave (p. ej. FIL-57), en todos los proyectos, y desde cuándo.",
      annotations: READ_ONLY,
    },
    async () => {
      const { state, projects } = await reader.home();
      return json(whatsRunningResult(state, projects));
    },
  );

  server.registerTool(
    "recent_activity",
    {
      title: "Actividad reciente",
      description: `Feed corto de lo que pasó en Plania, lo más nuevo primero. Filtra por proyecto y por fechas. Máximo ${ACTIVITY_MAX_LIMIT} líneas.`,
      inputSchema: z.object({
        project: slugSchema.optional(),
        since: dateInput.optional(),
        until: dateInput.optional(),
        limit: z.number().int().min(1).max(ACTIVITY_MAX_LIMIT).optional().describe(`Por defecto ${ACTIVITY_DEFAULT_LIMIT}.`),
      }),
      annotations: READ_ONLY,
    },
    async ({ project, since, until, limit }) => {
      const q: ActivityQuery = {
        project,
        since: parseDate(since, false),
        until: parseDate(until, true),
        limit: limit ?? ACTIVITY_DEFAULT_LIMIT,
      };
      if (q.since && q.until && q.since > q.until) return toolError("`since` es posterior a `until`.");
      const { state, rows } = await reader.activity(q);
      return json(recentActivityResult(state, rows, q));
    },
  );

  server.registerTool(
    "sync_status",
    {
      title: "Estado de la sincronización",
      description:
        "Cuándo llegó el último latido de Plania local y si Light está al día (deja de estarlo tras 10 minutos sin sincronizar).",
      annotations: READ_ONLY,
    },
    async () => {
      return json(syncStatusResult(await reader.state(), now()));
    },
  );
}
