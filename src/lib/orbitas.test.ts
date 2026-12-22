import { describe, expect, it } from "vitest";
import type { ProjectData } from "@/contract/light-contract";
import { MAP_SIZE, orbitMapOf, PHASE_RADIUS, runFor, tocaFor } from "./orbitas";

const col = { count: 0, in_progress: false };
const rail: ProjectData["rail"] = {
  columns: { idea: col, research: col, design: col, plan: col, list: col, build: col, review: col },
  next_key: null,
  paused: false,
};
const initiative = (key: string, title: string, status: string, extra: Partial<ProjectData["initiatives"][number]> = {}) => ({
  key,
  title,
  status,
  next_action: null,
  pr: null,
  updated_at: "2026-12-15T11:30:00Z",
  ...extra,
});
const data = (over: Partial<ProjectData> = {}): ProjectData => ({
  initiatives: [],
  ideas: [],
  running: [],
  te_toca: { count: 0, items: [] },
  rail,
  ...over,
});

describe("orbitMapOf", () => {
  const sample = data({
    initiatives: [
      initiative("PL-42", "Panel de órbitas", "planning"),
      initiative("PL-40", "Exportar a CSV", "active", { pr: { number: 88, url: "https://github.com/x/y/pull/88", state: "open" } }),
      initiative("PL-38", "Sesiones en Salud", "in_review"),
      initiative("PL-37", "Modo día", "shipping"),
    ],
    running: [{ agent: "Ada", role: "Constructora", task_key: "PL-40-2", since: "2026-12-15T11:00:00Z" }],
    te_toca: { count: 1, items: [{ title: "Aprobar el plan del panel de órbitas", kind: "plan", column: "plan", key: null, since: null, about: null, card: null }] },
  });

  it("puts each initiative on the ring of its phase, marked by what happens to it", () => {
    const m = orbitMapOf(sample, { paused: false });
    const by = (k: string) => m.bodies.find((b) => b.key === k)!;
    expect(by("PL-42")).toMatchObject({ phase: 0, mark: "owner" });
    expect(by("PL-40")).toMatchObject({ phase: 2, mark: "agent" });
    expect(by("PL-38")).toMatchObject({ phase: 2, mark: "still" });
    expect(by("PL-37")).toMatchObject({ phase: 3, mark: "still" });
    for (const b of m.bodies) expect(Math.hypot(b.x - MAP_SIZE / 2, b.y - MAP_SIZE / 2)).toBeCloseTo(PHASE_RADIUS[b.phase], 0);
    expect(m.names.map((n) => n.phase)).toEqual([0, 1, 2, 3]);
  });

  it("paused: nobody works, so no agent marks", () => {
    expect(orbitMapOf(sample, { paused: true }).bodies.some((b) => b.mark === "agent")).toBe(false);
  });

  it("an initiative on hold is marked as stopped", () => {
    const m = orbitMapOf(data({ initiatives: [initiative("A-1", "Uno", "on hold")] }), { paused: false });
    expect(m.bodies[0]).toMatchObject({ phase: 0, mark: "hold" });
  });

  it("keeps bodies apart, off the ring names, and their keys clear of everything", () => {
    const many = data({ initiatives: Array.from({ length: 9 }, (_, n) => initiative(`B-${n}`, `Cosa ${n}`, n % 2 ? "active" : "planning")) });
    const m = orbitMapOf(many, { paused: false });
    for (const ring of [0, 1]) {
      const on = m.bodies.filter((b) => b.phase === ring).sort((a, b) => a.angle - b.angle);
      for (let n = 1; n < on.length; n++) expect(Math.hypot(on[n]!.x - on[n - 1]!.x, on[n]!.y - on[n - 1]!.y)).toBeGreaterThan(30);
      for (const b of on) expect(b.angle > 20 && b.angle < 340).toBe(true);
    }
    expect(m.bodies.filter((b) => b.label).length).toBeGreaterThan(5);
  });

  it("a crowded ring folds the rest into one «+N», keeping what waits on the owner", () => {
    const crowded = data({
      initiatives: Array.from({ length: 8 }, (_, n) => initiative(`C-${n}`, `Publica ${n}`, "shipping")),
      te_toca: { count: 1, items: [{ title: "Revisar publica 7", kind: "plan", column: "review", key: null, since: null, about: null, card: null }] },
    });
    const m = orbitMapOf(crowded, { paused: false });
    const more = m.bodies.find((b) => b.mark === "more")!;
    expect(more.folded + m.bodies.filter((b) => b.mark !== "more").length).toBe(8);
    expect(m.bodies.some((b) => b.key === "C-7" && b.mark === "owner")).toBe(true);
  });

  it("matches what waits by its title and an agent by the initiative's key or its steps", () => {
    expect(tocaFor(sample.te_toca.items, "panel de ÓRBITAS")).toBeDefined();
    expect(runFor(sample.running, "PL-40")?.agent).toBe("Ada");
    expect(runFor(sample.running, "PL-4")).toBeUndefined();
  });
});
