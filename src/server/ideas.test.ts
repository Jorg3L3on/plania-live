import { describe, expect, it } from "vitest";
import { addIdea, canDelete, deleteIdea, ideaStateLabel, IDEAS_DAY_MS, normalizeIdeaText } from "./ideas";
import { memoryIdeaStore } from "./ideas-memory";

const NOW = new Date("2026-12-14T12:00:00.000Z");
const store = () => memoryIdeaStore({ projects: ["filo"], clock: () => NOW });

describe("normalizeIdeaText", () => {
  it("trims, rejects empty and enforces 2,000 characters after trimming", () => {
    expect(normalizeIdeaText("  hola \n")).toEqual({ ok: true, text: "hola" });
    expect(normalizeIdeaText(" \n\t ")).toEqual({ ok: false, error: "empty" });
    expect(normalizeIdeaText(undefined)).toEqual({ ok: false, error: "empty" });
    expect(normalizeIdeaText(`  ${"x".repeat(2000)}  `)).toMatchObject({ ok: true });
    expect(normalizeIdeaText("x".repeat(2001))).toEqual({ ok: false, error: "too_long" });
  });
});

describe("addIdea", () => {
  it("creates a pending idea with its source", async () => {
    const s = store();
    const r = await addIdea(s, { project: "filo", text: " Idea ", source: "screen" }, NOW);
    expect(r).toMatchObject({ ok: true, idea: { projectSlug: "filo", text: "Idea", source: "screen", status: "pending", planiaKey: null } });
  });

  it("refuses a project that isn't in the last snapshot, or isn't a slug", async () => {
    const s = store();
    expect(await addIdea(s, { project: "otro", text: "x", source: "screen" }, NOW)).toEqual({ ok: false, error: "unknown_project" });
    expect(await addIdea(s, { project: "../filo", text: "x", source: "screen" }, NOW)).toEqual({ ok: false, error: "unknown_project" });
    expect(await addIdea(s, { project: null, text: "x", source: "screen" }, NOW)).toEqual({ ok: false, error: "unknown_project" });
    expect(s.rows).toHaveLength(0);
  });

  it("allows 20 ideas a day across screen and MCP, then refuses until the day has passed", async () => {
    const s = store();
    for (let i = 0; i < 20; i++) {
      const r = await addIdea(s, { project: "filo", text: `idea ${i}`, source: i % 2 ? "mcp" : "screen" }, NOW);
      expect(r.ok, `idea ${i}`).toBe(true);
    }
    const refused = await addIdea(s, { project: "filo", text: "una más", source: "screen" }, new Date(NOW.getTime() + 60_000));
    expect(refused).toMatchObject({ ok: false, error: "daily_limit" });
    expect(refused.ok === false && refused.retryAfterS).toBe(IDEAS_DAY_MS / 1000 - 60);
    expect(s.rows).toHaveLength(20);

    const nextDay = await addIdea(s, { project: "filo", text: "mañana", source: "mcp" }, new Date(NOW.getTime() + IDEAS_DAY_MS));
    expect(nextDay.ok).toBe(true);
  });

  it("doesn't count refused ideas against the limit", async () => {
    const s = store();
    for (let i = 0; i < 30; i++) await addIdea(s, { project: "filo", text: " ", source: "screen" }, NOW);
    for (let i = 0; i < 30; i++) await addIdea(s, { project: "nope", text: "x", source: "screen" }, NOW);
    expect((await addIdea(s, { project: "filo", text: "vale", source: "screen" }, NOW)).ok).toBe(true);
  });

  it("deleting a pending idea doesn't give its slot back", async () => {
    const s = store();
    for (let i = 0; i < 20; i++) {
      const r = await addIdea(s, { project: "filo", text: `idea ${i}`, source: "screen" }, NOW);
      if (r.ok) await deleteIdea(s, r.idea.id);
    }
    expect(await addIdea(s, { project: "filo", text: "otra", source: "screen" }, NOW)).toMatchObject({ ok: false, error: "daily_limit" });
  });
});

describe("deleteIdea", () => {
  it("deletes only ideas Plania hasn't picked up", async () => {
    const s = store();
    const ids: string[] = [];
    for (const status of ["pending", "delivered", "accepted", "discarded"] as const) {
      const r = await addIdea(s, { project: "filo", text: status, source: "screen" }, NOW);
      if (!r.ok) throw new Error("setup");
      r.idea.status = status;
      ids.push(r.idea.id);
    }
    expect(await deleteIdea(s, ids[0])).toEqual({ ok: true });
    for (const id of ids.slice(1)) expect(await deleteIdea(s, id)).toEqual({ ok: false, error: "not_deletable" });
    expect(s.rows.map((r) => r.status)).toEqual(["delivered", "accepted", "discarded"]);
  });

  it("refuses unknown or malformed ids", async () => {
    const s = store();
    expect(await deleteIdea(s, "00000000-0000-4000-8000-000000000000")).toEqual({ ok: false, error: "not_deletable" });
    expect(await deleteIdea(s, "' or 1=1")).toEqual({ ok: false, error: "not_deletable" });
    expect(await deleteIdea(s, 42)).toEqual({ ok: false, error: "not_deletable" });
  });

  it("canDelete matches the rule the store enforces", () => {
    expect(canDelete({ status: "pending" })).toBe(true);
    for (const status of ["delivered", "accepted", "discarded"] as const) expect(canDelete({ status })).toBe(false);
  });
});

describe("ideaStateLabel", () => {
  it("phrases each state for the screen", () => {
    expect(ideaStateLabel({ status: "pending", planiaKey: null })).toBe("esperando tu toque");
    expect(ideaStateLabel({ status: "delivered", planiaKey: null })).toBe("esperando tu toque");
    expect(ideaStateLabel({ status: "accepted", planiaKey: "FIL-60" })).toBe("en Plania como FIL-60");
    expect(ideaStateLabel({ status: "discarded", planiaKey: null })).toBe("descartada");
  });
});
