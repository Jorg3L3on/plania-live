// Plania's Panel as orbits (plania/ui/src/lib/orbitas.ts), for Light: a project's open things as glyphs around a core.
// Three rings: the inner one is what is being built or waits on the owner («Ahora»), the middle one what is planned or
// waits its turn («Siguiente»), the outer one ideas still being thought («Ideas»). Closer to the centre is closer to
// going out; the angle on a ring is how far the thing is inside it (12 o'clock = just entered, clockwise).
// Light's snapshot has no steps per initiative, so a glyph's edge is its phase (plan, build, review, ship) or, for an
// idea, the stops it went through. Pure, so the tests call it without a browser.
import type { ProjectData } from "@/contract/light-contract";
import { IDEA_STAGES, RAIL_COLUMNS } from "./stages";

export const RINGS = ["now", "next", "idea"] as const;
export type Ring = (typeof RINGS)[number];
/** Ring radii in px on the stage (Plania's accepted size). */
export const RADIUS: Record<Ring, number> = { now: 118, next: 206, idea: 292 };

/** What a glyph says by its colour: someone works it, it waits on the owner, it is on hold, it waits its turn, an
 *  idea, an idea just left from Light. */
export type Estado = "moving" | "owner" | "stopped" | "queued" | "idea" | "new";
export type Forma = "initiative" | "step" | "idea" | "new";
export type PasoState = "done" | "now" | "next";
export type Paso = { title: string; s: PasoState };
type Initiative = ProjectData["initiatives"][number];
type Idea = ProjectData["ideas"][number];
type Running = ProjectData["running"][number];
type TeTocaItem = ProjectData["te_toca"]["items"][number];

export type Punto = {
  id: string;
  title: string;
  /** Plania's key, when the thing has one. */
  key: string | null;
  kind: "initiative" | "idea" | "toca" | "run";
  ring: Ring;
  /** Degrees clockwise from 12 o'clock, 0 to 360. */
  angle: number;
  size: number;
  forma: Forma;
  estado: Estado;
  pasos: Paso[];
  done: number;
  total: number;
  movedAt: string | null;
  /** Comet tail in degrees: it moved in the last 24 hours (longer the more recent). */
  trail: number;
  stoppedDays: number | null;
  /** What the card says beside the title. */
  status: string | null;
  nextAction: string | null;
  pr: Initiative["pr"];
  agent: Running | null;
  toca: TeTocaItem | null;
  /** The things folded into a cluster («+N»). */
  folded: Punto[] | null;
};

export type Orbitas = {
  puntos: Punto[];
  toca: TeTocaItem[];
  counts: { moving: number; owner: number; stopped: number };
  /** The number at the core: what is moving now (0 while paused). */
  core: number;
  byId: Map<string, Punto>;
};

export const RING_CAP = 6;
export const GAP = 36;
const DAY = 86_400_000;

/** An initiative's phases, as its edge draws them. */
export const PHASES = ["Plan", "Construir", "Revisar", "Publicar"] as const;
const IDEA_STOPS: Record<Idea["stage"], string> = { idea: "Idea", research: "Investigación", design: "Diseño", planning: "Plan", ready: "Lista" };

const SIZE: Record<Ring, number> = { now: 42, next: 34, idea: 28 };
export const sizeOf = (ring: Ring): number => SIZE[ring];

/** Comet tail by how recently it moved: under an hour long, under six medium, under a day short. */
export function trailOf(movedAt: string | null, now: number): number {
  if (!movedAt) return 0;
  const ms = now - new Date(movedAt).getTime();
  if (ms < 0 || ms >= DAY) return 0;
  return ms < 3_600_000 ? 60 : ms < 6 * 3_600_000 ? 40 : 24;
}

const same = (a: string, b: string) => a.trim().toLowerCase() === b.trim().toLowerCase();
/** A run belongs to an initiative when it works the initiative or one of its steps (FIL-I3, FIL-I3-2). */
const runOf = (key: string, running: Running[]) => running.find((r) => r.task_key === key || r.task_key.startsWith(`${key}-`)) ?? null;

export function phaseOf(i: Initiative): number {
  const s = i.status.toLowerCase();
  if (s === "shipping") return 3;
  if (i.pr && (i.pr.state === "open" || i.pr.state === "draft")) return 2;
  if (s.includes("review")) return 2;
  if (s === "active" || s.includes("build") || s.includes("progress")) return 1;
  return 0;
}
const pasosAt = (titles: readonly string[], at: number): Paso[] => titles.map((title, i) => ({ title, s: i < at ? "done" : i === at ? "now" : "next" }));

const STATUS_WORDS: Record<string, string> = {
  planning: "Planificando",
  active: "En marcha",
  shipping: "Publicándose",
  "on hold": "En espera",
  in_review: "En revisión",
  building: "Construyéndose",
};
export const statusWord = (s: string) => STATUS_WORDS[s.toLowerCase()] ?? s;

/** Where a column of the stream sits on the orbits, and how far inside its ring. */
const COLUMN_AT: Record<(typeof RAIL_COLUMNS)[number], [Ring, number]> = {
  idea: ["idea", 0.1],
  research: ["idea", 0.3],
  design: ["idea", 0.5],
  plan: ["next", 0.3],
  list: ["next", 0.7],
  build: ["now", 0.3],
  review: ["now", 0.65],
};

type Base = Omit<Punto, "size" | "done" | "total" | "trail" | "folded" | "stoppedDays"> & { stoppedSince?: string | null };

export function orbitasOf(data: ProjectData, { now, paused }: { now: number; paused: boolean }): Orbitas {
  const toca = [...data.te_toca.items];
  const left = [...toca];
  const takeToca = (title: string) => {
    const i = left.findIndex((t) => same(t.title, title));
    return i >= 0 ? left.splice(i, 1)[0]! : null;
  };
  const runsLeft = [...data.running];
  const takeRun = (key: string) => {
    const r = runOf(key, runsLeft);
    if (r) runsLeft.splice(runsLeft.indexOf(r), 1);
    return r;
  };

  const base: Base[] = [];
  for (const i of data.initiatives) {
    const phase = phaseOf(i);
    const hold = i.status.toLowerCase() === "on hold";
    const ring: Ring = hold || phase === 0 ? "next" : "now";
    const agent = takeRun(i.key);
    const t = takeToca(i.title);
    const estado: Estado = t ? "owner" : agent ? "moving" : hold ? "stopped" : "queued";
    const progress = ring === "next" ? (hold ? 0.6 : 0.2) : phase === 1 ? 0.3 : phase === 2 ? 0.65 : 0.9;
    base.push({ id: i.key, title: i.title, key: i.key, kind: "initiative", ring, angle: progress * 360, forma: "initiative", estado, pasos: pasosAt(PHASES, phase), movedAt: agent?.since ?? i.updated_at, status: i.status, nextAction: i.next_action, pr: i.pr, agent, toca: t, stoppedSince: hold ? i.updated_at : null });
  }
  for (const idea of data.ideas) {
    const at = IDEA_STAGES.indexOf(idea.stage);
    const ready = idea.stage === "ready";
    const agent = takeRun(idea.key);
    const t = takeToca(idea.title);
    const fresh = idea.from_light && idea.stage === "idea";
    const estado: Estado = t ? "owner" : agent ? "moving" : fresh ? "new" : ready ? "queued" : "idea";
    base.push({ id: idea.key, title: idea.title, key: idea.key, kind: "idea", ring: ready ? "next" : "idea", angle: (ready ? 0.8 : Math.min(0.95, (at + 0.5) / 4)) * 360, forma: fresh ? "new" : "idea", estado, pasos: pasosAt(IDEA_STAGES.map((s) => IDEA_STOPS[s]), at), movedAt: agent?.since ?? idea.updated_at, status: IDEA_STOPS[idea.stage], nextAction: null, pr: null, agent, toca: t });
  }
  // What waits on the owner with no initiative or idea of its own stands where its work is. A glyph with one phase
  // draws its whole edge in its state's colour.
  left.forEach((t, n) => {
    const [ring, p] = COLUMN_AT[t.column];
    base.push({ id: `toca-${n}`, title: t.title, key: null, kind: "toca", ring, angle: p * 360, forma: "step", estado: "owner", pasos: [{ title: t.title, s: "done" }], movedAt: null, status: null, nextAction: null, pr: null, agent: null, toca: t });
  });
  // An agent on a ticket the snapshot does not list (FIL-57) is still work moving now.
  for (const r of runsLeft) {
    base.push({ id: `run-${r.task_key}`, title: r.task_key, key: r.task_key, kind: "run", ring: "now", angle: 0.3 * 360, forma: "step", estado: "moving", pasos: [{ title: r.task_key, s: "done" }], movedAt: r.since, status: null, nextAction: null, pr: null, agent: r, toca: null });
  }

  const all: Punto[] = base.map(({ stoppedSince, ...b }) => ({
    ...b,
    size: sizeOf(b.ring),
    done: b.pasos.filter((p) => p.s === "done").length,
    total: b.pasos.length,
    trail: paused || b.estado !== "moving" ? 0 : trailOf(b.movedAt, now),
    stoppedDays: b.estado === "stopped" && stoppedSince ? Math.max(0, Math.floor((now - new Date(stoppedSince).getTime()) / DAY)) : null,
    folded: null,
  }));

  const KEEP: Record<Estado, number> = { owner: 0, moving: 1, new: 2, stopped: 3, queued: 4, idea: 5 };
  const orbit: Punto[] = [];
  for (const ring of RINGS) {
    let on = all.filter((p) => p.ring === ring);
    if (on.length > RING_CAP) {
      const ranked = [...on].sort((a, b) => KEEP[a.estado] - KEEP[b.estado] || (b.movedAt ?? "").localeCompare(a.movedAt ?? ""));
      const keep = new Set(ranked.slice(0, RING_CAP - 1));
      const folded = on.filter((p) => !keep.has(p));
      on = on.filter((p) => keep.has(p));
      on.push({
        id: `+${ring}`,
        title: `+${folded.length}`,
        key: null,
        kind: "idea",
        ring,
        angle: 345,
        size: sizeOf(ring),
        forma: "idea",
        // The colour of the most pressing thing inside it, so nothing amber or moving hides as grey.
        estado: folded.map((p) => p.estado).sort((a, b) => KEEP[a] - KEEP[b])[0] ?? "queued",
        pasos: [],
        done: 0,
        total: folded.length,
        movedAt: null,
        trail: 0,
        stoppedDays: null,
        status: null,
        nextAction: null,
        pr: null,
        agent: null,
        toca: null,
        folded,
      });
    }
    spread(on, RADIUS[ring]);
    orbit.push(...on);
  }

  const moving = all.filter((p) => p.estado === "moving" || (p.estado === "owner" && p.agent)).length;
  return {
    puntos: orbit,
    toca,
    counts: { moving, owner: all.filter((p) => p.estado === "owner").length, stopped: all.filter((p) => p.estado === "stopped").length },
    core: paused ? 0 : moving,
    byId: new Map([...all, ...orbit].map((p) => [p.id, p])),
  };
}

// ---- placing them (Plania's rules, unchanged)

export const needOf = (a: number, b: number): number => (a + b) / 2 + GAP;

/** Spread the glyphs of one ring so no two stand closer than they need, moving each as little as possible. */
export function spread(items: { angle: number; size: number }[], r: number): void {
  const n = items.length;
  if (n < 2) return;
  const circ = 2 * Math.PI * r;
  const need = (i: number, j: number) => (needOf(items[i]!.size, items[j]!.size) / circ) * 360;
  const total = items.reduce((s, _, i) => s + need(i, (i + 1) % n), 0);
  items.sort((a, b) => a.angle - b.angle);
  if (total >= 360) {
    const start = items[0]!.angle;
    items.forEach((it, i) => (it.angle = (start + (i * 360) / n) % 360));
    return;
  }
  for (let pass = 0; pass < 200; pass++) {
    let moved = false;
    for (let i = 0; i < n; i++) {
      const j = (i + 1) % n;
      const a = items[i]!.angle;
      let b = items[j]!.angle;
      if (j === 0) b += 360;
      const gap = b - a;
      const want = need(i, j);
      if (gap < want - 0.01) {
        const push = (want - gap) / 2;
        items[i]!.angle = (a - push + 360) % 360;
        items[j]!.angle = (items[j]!.angle + push) % 360;
        moved = true;
      }
    }
    if (!moved) break;
    items.sort((a, b) => a.angle - b.angle);
  }
}

const f = (n: number) => Math.round(n * 10) / 10;
export const polar = (cx: number, cy: number, r: number, angle: number): readonly [number, number] => [cx + r * Math.sin((angle * Math.PI) / 180), cy - r * Math.cos((angle * Math.PI) / 180)];

export function arcPath(cx: number, cy: number, r: number, a0: number, a1: number): string {
  if (a1 - a0 >= 359.99) return circlePath(cx, cy, r);
  const [x0, y0] = polar(cx, cy, r, a0);
  const [x1, y1] = polar(cx, cy, r, a1);
  return `M${f(x0)} ${f(y0)} A${f(r)} ${f(r)} 0 ${a1 - a0 > 180 ? 1 : 0} 1 ${f(x1)} ${f(y1)}`;
}

export const circlePath = (cx: number, cy: number, r: number): string => `M${f(cx - r)} ${f(cy)} a${f(r)} ${f(r)} 0 1 0 ${f(2 * r)} 0 a${f(r)} ${f(r)} 0 1 0 ${f(-2 * r)} 0`;

/** A glyph's edge split into its phases: done in its state's colour, the current one white, the rest dim. */
export function edgeOf(pasos: Paso[], size: number, stroke: number): Record<PasoState, string> {
  const c = size / 2;
  const r = c - stroke / 2 - 1;
  const out: Record<PasoState, string> = { done: "", now: "", next: "" };
  const n = pasos.length;
  if (n === 0) return out;
  if (n === 1) {
    out[pasos[0]!.s] = circlePath(c, c, r);
    return out;
  }
  const gap = n > 6 ? 7 : 12;
  const span = 360 / n;
  pasos.forEach((p, i) => {
    out[p.s] += (out[p.s] ? " " : "") + arcPath(c, c, r, i * span + gap / 2, (i + 1) * span - gap / 2);
  });
  return out;
}

/** The sparkle at a new idea's centre. */
export function newCorePath(size: number): string {
  const c = size / 2;
  const q = size * 0.14 * 1.5;
  return `M${f(c)} ${f(c - q)} Q${f(c)} ${f(c)} ${f(c + q)} ${f(c)} Q${f(c)} ${f(c)} ${f(c)} ${f(c + q)} Q${f(c)} ${f(c)} ${f(c - q)} ${f(c)} Q${f(c)} ${f(c)} ${f(c)} ${f(c - q)} Z`;
}
