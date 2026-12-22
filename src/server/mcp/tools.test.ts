import { describe, expect, it } from "vitest";
import { McpServer } from "@modelcontextprotocol/server";
import { memoryIdeaStore, type MemoryIdeaStore } from "@/server/ideas-memory";
import { fixtureActivity, fixtureProjects, fixtureReader, fixtureState, FIXTURE_NOW } from "./fixtures";
import {
  getProjectResult,
  listProjectsResult,
  READ_TOOL_NAMES,
  recentActivityResult,
  registerIdeaTools,
  registerReadTools,
  syncStatusResult,
  whatsRunningResult,
} from "./tools";

const SNAPSHOT = "2026-12-14T11:55:00.000Z";

describe("list_projects", () => {
  it("gives title, headline, paused, Te toca count and last snapshot per project", () => {
    const r = listProjectsResult(fixtureState, fixtureProjects);
    expect(r.snapshot_at).toBe(SNAPSHOT);
    expect(r.projects).toEqual([
      {
        slug: "filo",
        title: "Filo",
        headline: "Exportar a PDF en revisión",
        paused: false,
        te_toca: 1,
        running: 1,
        changed_at: "2026-12-14T11:40:00.000Z",
        snapshot_at: SNAPSHOT,
      },
      // Paused in Plania's rail even though the column says otherwise.
      expect.objectContaining({ slug: "mic", paused: true, te_toca: 0 }),
    ]);
  });

  it("says snapshot_at is null before the first sync", () => {
    expect(listProjectsResult(null, [])).toMatchObject({ snapshot_at: null, projects: [] });
  });
});

describe("get_project", () => {
  it("groups ideas by stage and lists only open or draft PRs", () => {
    const r = getProjectResult(fixtureState, fixtureProjects[0]);
    expect(r.snapshot_at).toBe(SNAPSHOT);
    expect(r.project.open_prs).toEqual([
      { key: "FIL-57", title: "Exportar a PDF", number: 42, state: "open", url: "https://github.com/acme/filo/pull/42" },
    ]);
    expect(r.project.ideas_by_stage).toEqual({
      idea: [{ key: "FIL-60", title: "Atajos de teclado", from_light: true, updated_at: "2026-12-13T09:00:00.000Z" }],
      research: [],
      design: [{ key: "FIL-61", title: "Plantillas", from_light: false, updated_at: "2026-12-13T10:00:00.000Z" }],
      planning: [],
      ready: [],
    });
    expect(r.project.initiatives).toHaveLength(2);
    expect(r.project.running).toEqual([{ agent: "Builder", role: "build", task_key: "FIL-58", since: "2026-12-14T11:00:00.000Z" }]);
    expect(r.project.te_toca.count).toBe(1);
    expect(r.project.te_toca.items[0]).toMatchObject({ key: "FIL-I3", about: "Exportar a PDF" });
    // The card is the owner's screen, not Claude's.
    expect(JSON.stringify(r)).not.toContain("SOLO EN PANTALLA");
    expect(r.project.te_toca.items[0]).not.toHaveProperty("card");
  });

  it("reads a project stored before contract v3 with key, since and about unknown", () => {
    const p = fixtureProjects[0];
    const old = { kind: "question", title: "¿PDF A4 o carta?", column: "build" } as (typeof p.data.te_toca.items)[number];
    const r = getProjectResult(fixtureState, { ...p, data: { ...p.data, te_toca: { count: 1, items: [old] } } });
    expect(r.project.te_toca.items).toEqual([{ kind: "question", title: "¿PDF A4 o carta?", column: "build", key: null, since: null, about: null }]);
  });
});

describe("whats_running", () => {
  it("lists the agent per key across projects, oldest first", () => {
    const r = whatsRunningResult(fixtureState, fixtureProjects);
    expect(r).toEqual({
      snapshot_at: SNAPSHOT,
      count: 2,
      running: [
        { project: "mic", project_title: "Mic", task_key: "MIC-12", agent: "Researcher", role: "research", since: "2026-12-14T10:30:00.000Z" },
        { project: "filo", project_title: "Filo", task_key: "FIL-58", agent: "Builder", role: "build", since: "2026-12-14T11:00:00.000Z" },
      ],
    });
  });
});

describe("recent_activity", () => {
  it("echoes the filter and maps rows", () => {
    const q = { project: "filo", limit: 50 };
    const r = recentActivityResult(fixtureState, fixtureActivity.slice(0, 1), q);
    expect(r).toEqual({
      snapshot_at: SNAPSHOT,
      filter: { project: "filo", since: null, until: null, limit: 50 },
      count: 1,
      activity: [{ project: "filo", at: "2026-12-14T11:40:00.000Z", kind: "pr", line: "FIL-57: PR #42 abierto" }],
    });
  });
});

describe("sync_status", () => {
  it("is current until the next beat Plania promised, plus the grace", () => {
    const r = syncStatusResult(fixtureState, FIXTURE_NOW);
    expect(r).toMatchObject({
      snapshot_at: SNAPSHOT,
      last_heartbeat_at: SNAPSHOT,
      minutes_since: 5,
      current: true,
      schema_matches: true,
      next_beat_by: "2026-12-14T12:10:00.000Z",
      // An idle gap (15 min): five minutes of grace.
      stale_at: "2026-12-14T12:15:00.000Z",
      stale_after_minutes: 20,
    });
    expect(syncStatusResult(fixtureState, new Date("2026-12-14T12:14:59.000Z")).current).toBe(true);
  });

  it("is stale once that time has passed", () => {
    const r = syncStatusResult(fixtureState, new Date("2026-12-14T12:15:00.000Z"));
    expect(r).toMatchObject({ current: false, minutes_since: 20 });
    expect(r.note).toContain("no sincronizó cuando dijo");
  });

  it("is stale a minute after a missed busy beat", () => {
    const busy = { ...fixtureState, nextBeatBy: new Date("2026-12-14T11:55:30.000Z") };
    expect(syncStatusResult(busy, new Date("2026-12-14T11:56:29.000Z")).current).toBe(true);
    expect(syncStatusResult(busy, new Date("2026-12-14T11:56:30.000Z"))).toMatchObject({ current: false, stale_at: "2026-12-14T11:56:30.000Z" });
  });

  it("keeps the old 10 minutes for a snapshot without a promise", () => {
    const old = { ...fixtureState, nextBeatBy: null };
    expect(syncStatusResult(old, new Date("2026-12-14T12:04:59.000Z")).current).toBe(true);
    expect(syncStatusResult(old, new Date("2026-12-14T12:05:00.000Z"))).toMatchObject({ current: false, stale_after_minutes: 10, next_beat_by: null });
  });

  it("flags a contract version mismatch", () => {
    expect(syncStatusResult({ ...fixtureState, schemaVersion: 1 }, FIXTURE_NOW)).toMatchObject({ schema_matches: false });
  });

  it("handles no sync yet", () => {
    expect(syncStatusResult(null, FIXTURE_NOW)).toMatchObject({ snapshot_at: null, current: false, minutes_since: null });
  });
});

describe("registered tools", () => {
  async function callTool(name: string, args: Record<string, unknown> = {}, ideas: MemoryIdeaStore = memoryIdeaStore()) {
    const server = new McpServer({ name: "t", version: "0" });
    registerReadTools(server, fixtureReader(), () => FIXTURE_NOW);
    registerIdeaTools(server, fixtureReader(), ideas, () => FIXTURE_NOW);
    // Reach the registered callback the same way the SDK does, without a transport.
    const tool = (server as unknown as { _registeredTools: Record<string, { handler: (a: unknown, c: unknown) => Promise<unknown> }> })
      ._registeredTools[name];
    return tool.handler(args, {}) as Promise<{ content: { text: string }[]; isError?: boolean; structuredContent?: unknown }>;
  }

  it("every read tool answers with snapshot_at", async () => {
    const args: Record<string, Record<string, unknown>> = { get_project: { project: "filo" } };
    for (const name of READ_TOOL_NAMES) {
      const res = await callTool(name, args[name]);
      expect(res.isError, name).toBeFalsy();
      expect(JSON.parse(res.content[0].text).snapshot_at, name).toBe(SNAPSHOT);
    }
  });

  it("get_project explains an unknown slug", async () => {
    const res = await callTool("get_project", { project: "nope" });
    expect(res.isError).toBe(true);
    expect(res.content[0].text).toContain("list_projects");
  });

  it("recent_activity filters by project and by whole days", async () => {
    const res = await callTool("recent_activity", { project: "filo", since: "2026-12-12", until: "2026-12-12" });
    const body = JSON.parse(res.content[0].text);
    expect(body.activity.map((a: { line: string }) => a.line)).toEqual(["FIL-60 llegó de Plania Light"]);
    expect(body.filter).toEqual({ project: "filo", since: "2026-12-12T00:00:00.000Z", until: "2026-12-12T23:59:59.999Z", limit: 50 });
  });

  describe("add_idea", () => {
    const store = () => memoryIdeaStore({ projects: ["filo", "mic"], clock: () => FIXTURE_NOW });

    it("stores a trimmed idea from MCP as pending and answers with snapshot_at", async () => {
      const ideas = store();
      const res = await callTool("add_idea", { project: "filo", text: "  Atajos para exportar  " }, ideas);
      expect(res.isError).toBeFalsy();
      const body = JSON.parse(res.content[0].text);
      expect(body.snapshot_at).toBe(SNAPSHOT);
      expect(body.idea).toMatchObject({ project: "filo", text: "Atajos para exportar", source: "mcp", status: "pending", plania_key: null, state: "esperando tu toque" });
      expect(ideas.rows).toHaveLength(1);
      expect(ideas.rows[0]).toMatchObject({ source: "mcp", status: "pending" });
    });

    it("refuses a project that isn't in Light", async () => {
      const ideas = store();
      const res = await callTool("add_idea", { project: "nope", text: "Algo" }, ideas);
      expect(res.isError).toBe(true);
      expect(res.content[0].text).toContain("list_projects");
      expect(res.structuredContent).toMatchObject({ code: "unknown_project", snapshot_at: SNAPSHOT });
      expect(ideas.rows).toHaveLength(0);
    });

    it("refuses empty and too-long text", async () => {
      const ideas = store();
      expect((await callTool("add_idea", { project: "filo", text: "   " }, ideas)).structuredContent).toMatchObject({ code: "empty" });
      expect((await callTool("add_idea", { project: "filo", text: "x".repeat(2001) }, ideas)).structuredContent).toMatchObject({ code: "too_long" });
      expect(ideas.rows).toHaveLength(0);
    });

    it("stops at 20 ideas a day, shared with the screen", async () => {
      const ideas = store();
      const { addIdea } = await import("@/server/ideas");
      for (let i = 0; i < 19; i++) expect((await addIdea(ideas, { project: "mic", text: `s${i}`, source: "screen" }, FIXTURE_NOW)).ok).toBe(true);
      expect((await callTool("add_idea", { project: "filo", text: "la 20" }, ideas)).isError).toBeFalsy();
      const res = await callTool("add_idea", { project: "filo", text: "la 21" }, ideas);
      expect(res.isError).toBe(true);
      expect(res.structuredContent).toMatchObject({ code: "daily_limit" });
      expect(res.content[0].text).toContain("20");
      expect(ideas.rows).toHaveLength(20);
    });
  });

  describe("list_ideas", () => {
    it("lists ideas with their state, newest first, and snapshot_at", async () => {
      const ideas = memoryIdeaStore({ projects: ["filo", "mic"] });
      const at = (m: number) => new Date(FIXTURE_NOW.getTime() - m * 60_000);
      const base = { source: "screen" as const, planiaKey: null, updatedAt: FIXTURE_NOW };
      ideas.rows.push(
        { ...base, id: "00000000-0000-4000-8000-000000000001", projectSlug: "filo", text: "a", status: "accepted", planiaKey: "FIL-60", createdAt: at(30) },
        { ...base, id: "00000000-0000-4000-8000-000000000002", projectSlug: "filo", text: "b", status: "discarded", createdAt: at(20) },
        { ...base, id: "00000000-0000-4000-8000-000000000003", projectSlug: "mic", text: "c", status: "delivered", createdAt: at(10) },
        { ...base, id: "00000000-0000-4000-8000-000000000004", projectSlug: "filo", text: "d", status: "pending", source: "mcp", createdAt: at(5) },
      );
      const res = await callTool("list_ideas", {}, ideas);
      const body = JSON.parse(res.content[0].text);
      expect(body.snapshot_at).toBe(SNAPSHOT);
      expect(body.ideas.map((i: { text: string; status: string; plania_key: string | null; state: string }) => [i.text, i.status, i.plania_key, i.state])).toEqual([
        ["d", "pending", null, "esperando tu toque"],
        ["c", "delivered", null, "esperando tu toque"],
        ["b", "discarded", null, "descartada"],
        ["a", "accepted", "FIL-60", "en Plania como FIL-60"],
      ]);
      const filo = JSON.parse((await callTool("list_ideas", { project: "filo", limit: 2 }, ideas)).content[0].text);
      expect(filo.ideas.map((i: { text: string }) => i.text)).toEqual(["d", "b"]);
      expect(filo.filter).toEqual({ project: "filo" });
    });
  });
});
