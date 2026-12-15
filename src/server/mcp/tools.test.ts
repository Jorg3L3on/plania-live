import { describe, expect, it } from "vitest";
import { McpServer } from "@modelcontextprotocol/server";
import { fixtureActivity, fixtureProjects, fixtureReader, fixtureState, FIXTURE_NOW } from "./fixtures";
import {
  getProjectResult,
  listProjectsResult,
  READ_TOOL_NAMES,
  recentActivityResult,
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
  it("is current within 10 minutes of the last heartbeat", () => {
    const r = syncStatusResult(fixtureState, FIXTURE_NOW);
    expect(r).toMatchObject({ snapshot_at: SNAPSHOT, last_heartbeat_at: SNAPSHOT, minutes_since: 5, current: true, schema_matches: true });
  });

  it("is stale after 10 minutes", () => {
    const r = syncStatusResult(fixtureState, new Date("2026-12-14T12:05:00.000Z"));
    expect(r).toMatchObject({ current: false, minutes_since: 10 });
    expect(r.note).toContain("10 minutos");
  });

  it("flags a contract version mismatch", () => {
    expect(syncStatusResult({ ...fixtureState, schemaVersion: 2 }, FIXTURE_NOW)).toMatchObject({ schema_matches: false });
  });

  it("handles no sync yet", () => {
    expect(syncStatusResult(null, FIXTURE_NOW)).toMatchObject({ snapshot_at: null, current: false, minutes_since: null });
  });
});

describe("registered tools", () => {
  async function callTool(name: string, args: Record<string, unknown> = {}) {
    const server = new McpServer({ name: "t", version: "0" });
    registerReadTools(server, fixtureReader(), () => FIXTURE_NOW);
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
});
