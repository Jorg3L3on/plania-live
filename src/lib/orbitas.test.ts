import { describe, expect, it } from "vitest";
import type { ProjectData } from "@/contract/light-contract";
import { orbitasOf, RING_CAP } from "./orbitas";

const NOW = Date.parse("2026-12-15T12:00:00Z");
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

describe("orbitasOf", () => {
  it("puts active work on Ahora and planned work on Siguiente, with its phase as the edge", () => {
    const o = orbitasOf(data({ initiatives: [initiative("FIL-I1", "Login", "Active"), initiative("FIL-I2", "Pagos", "Planning")] }), { now: NOW, paused: false });
    const login = o.byId.get("FIL-I1")!;
    const pagos = o.byId.get("FIL-I2")!;
    expect([login.ring, login.estado, login.done, login.total]).toEqual(["now", "queued", 1, 4]);
    expect([pagos.ring, pagos.done]).toEqual(["next", 0]);
  });

  it("an agent on a step of an initiative makes it move, with a tail when it moved today", () => {
    const o = orbitasOf(
      data({
        initiatives: [initiative("FIL-I1", "Login", "Active")],
        running: [{ agent: "dev", role: "Dev", task_key: "FIL-I1-2", since: "2026-12-15T11:45:00Z" }],
      }),
      { now: NOW, paused: false },
    );
    const p = o.byId.get("FIL-I1")!;
    expect(p.estado).toBe("moving");
    expect(p.trail).toBe(60);
    expect(o.core).toBe(1);
  });

  it("what waits on the owner turns its own thing amber, else stands in its column's ring", () => {
    const o = orbitasOf(
      data({
        initiatives: [initiative("FIL-I1", "Login", "Active")],
        te_toca: {
          count: 2,
          items: [
            { kind: "delivery", title: "login", column: "review" },
            { kind: "question", title: "¿Qué color?", column: "design" },
          ],
        },
      }),
      { now: NOW, paused: false },
    );
    expect(o.byId.get("FIL-I1")!.estado).toBe("owner");
    const loose = [...o.byId.values()].find((p) => p.kind === "toca")!;
    expect([loose.ring, loose.estado, loose.title]).toEqual(["idea", "owner", "¿Qué color?"]);
    expect(o.counts.owner).toBe(2);
  });

  it("a run on a ticket the snapshot does not list still shows as moving work", () => {
    const o = orbitasOf(data({ running: [{ agent: "dev", role: "Dev", task_key: "FIL-57", since: "2026-12-15T11:00:00Z" }] }), { now: NOW, paused: false });
    expect(o.puntos.map((p) => [p.title, p.ring, p.estado])).toEqual([["FIL-57", "now", "moving"]]);
  });

  it("ideas sit on the outer ring by stage; ready ones wait on Siguiente; one left from Light is new", () => {
    const idea = (key: string, stage: ProjectData["ideas"][number]["stage"], from_light = false) => ({ key, title: key, stage, from_light, updated_at: "2026-12-01T00:00:00Z" });
    const o = orbitasOf(data({ ideas: [idea("FIL-IDEA1", "research"), idea("FIL-IDEA2", "ready"), idea("FIL-IDEA3", "idea", true)] }), { now: NOW, paused: false });
    expect(o.byId.get("FIL-IDEA1")!.ring).toBe("idea");
    expect(o.byId.get("FIL-IDEA2")!.ring).toBe("next");
    expect(o.byId.get("FIL-IDEA3")!.estado).toBe("new");
  });

  it("a crowded ring folds the rest into one «+N» glyph, amber when something inside waits", () => {
    const ideas = Array.from({ length: RING_CAP + 3 }, (_, i) => ({ key: `FIL-IDEA${i + 1}`, title: `Idea ${i + 1}`, stage: "idea" as const, from_light: false, updated_at: "2026-12-01T00:00:00Z" }));
    const o = orbitasOf(data({ ideas }), { now: NOW, paused: false });
    const ring = o.puntos.filter((p) => p.ring === "idea");
    expect(ring).toHaveLength(RING_CAP);
    expect(ring.find((p) => p.folded)!.folded).toHaveLength(4);
  });

  it("paused: nothing moves and no tails", () => {
    const o = orbitasOf(
      data({ initiatives: [initiative("FIL-I1", "Login", "Active")], running: [{ agent: "dev", role: "", task_key: "FIL-I1", since: "2026-12-15T11:45:00Z" }] }),
      { now: NOW, paused: true },
    );
    expect(o.core).toBe(0);
    expect(o.byId.get("FIL-I1")!.trail).toBe(0);
  });

  it("keeps every glyph of a ring apart", () => {
    const initiatives = Array.from({ length: 5 }, (_, i) => initiative(`FIL-I${i + 1}`, `I${i + 1}`, "Active"));
    const o = orbitasOf(data({ initiatives }), { now: NOW, paused: false });
    const angles = o.puntos.map((p) => p.angle).sort((a, b) => a - b);
    for (let i = 1; i < angles.length; i++) expect(angles[i]! - angles[i - 1]!).toBeGreaterThan(20);
  });
});
