// The project page's orbit map: one ring per phase (Plan outermost, Publicar next to the core: closer to the centre is
// closer to going out), each open initiative a body on the ring of its phase, marked by what happens to it. Pure, so
// the tests call it without a browser; components/orbitas/sistema.tsx draws it.
import type { ProjectData } from "@/contract/light-contract";

type Initiative = ProjectData["initiatives"][number];
type Running = ProjectData["running"][number];
type TeTocaItem = ProjectData["te_toca"]["items"][number];

/** An initiative's phases. */
export const PHASES = ["Plan", "Construir", "Revisar", "Publicar"] as const;

export function phaseOf(i: Initiative): number {
  const s = i.status.toLowerCase();
  if (s === "shipping") return 3;
  if (i.pr && (i.pr.state === "open" || i.pr.state === "draft")) return 2;
  if (s.includes("review")) return 2;
  if (s === "active" || s.includes("build") || s.includes("progress")) return 1;
  return 0;
}

const STATUS_WORDS: Record<string, string> = {
  planning: "Planificando",
  active: "En marcha",
  shipping: "Publicándose",
  "on hold": "En espera",
  in_review: "En revisión",
  building: "Construyéndose",
};
export const statusWord = (s: string) => STATUS_WORDS[s.toLowerCase()] ?? s;

/** A point on a circle, by degrees clockwise from 12 o'clock. */
const polar = (cx: number, cy: number, r: number, angle: number): readonly [number, number] => [cx + r * Math.sin((angle * Math.PI) / 180), cy - r * Math.cos((angle * Math.PI) / 180)];

/** The map's square stage in px; the SVG scales it to its box. */
export const MAP_SIZE = 300;
const MC = MAP_SIZE / 2;
/** One ring per phase, Plan outermost: closer to the core is closer to going out. */
export const PHASE_RADIUS = [140, 106, 72, 38] as const;
/** The mono ring names sit inside each ring, between its line and the next one's, on the 12 o'clock axis. */
const RING_NAME_DROP = 17;
const MONO_W = 6.1;
const NAME_TRACK = 1;
/** Where each ring's bodies gather (degrees clockwise from 12): apart from ring to ring, never under the names. */
const PHASE_BASE = [240, 120, 315, 180] as const;
const BODY_NEED = 50;
const LABEL_H = 10;

export type BodyMark = "owner" | "agent" | "hold" | "still" | "more";
export type BodyLabel = { x: number; y: number; anchor: "start" | "middle" | "end" };
export type Body = {
  id: string;
  /** The initiative's key (the row it stands for), or «+N» for the ones folded on a crowded ring. */
  key: string;
  title: string;
  phase: number;
  angle: number;
  x: number;
  y: number;
  mark: BodyMark;
  /** Where its key is written, or null when no place is free (the list beside the map still names it). */
  label: BodyLabel | null;
  folded: number;
};
export type OrbitMap = { bodies: Body[]; names: { phase: number; x: number; y: number }[] };

/** What waits on the owner for this initiative: the waiting item whose title names it (the project page's rule). */
export const tocaFor = (items: readonly TeTocaItem[], title: string): TeTocaItem | undefined => items.find((t) => t.title.toLowerCase().includes(title.toLowerCase()));
/** The agent working this initiative or one of its steps. */
export const runFor = (running: readonly Running[], key: string): Running | undefined => running.find((r) => r.task_key === key || r.task_key.startsWith(`${key}-`));

const round = (n: number) => Math.round(n * 10) / 10;
type Box2 = [number, number, number, number];
const overlaps = (a: Box2, b: Box2) => a[0] < b[2] && b[0] < a[2] && a[1] < b[3] && b[1] < a[3];

/** The box a ring's name takes, so bodies and keys keep clear of it. */
function nameBox(phase: number): Box2 {
  const w = PHASES[phase]!.length * (MONO_W + NAME_TRACK);
  const base = MC - PHASE_RADIUS[phase] + RING_NAME_DROP;
  return [MC - w / 2 - 3, base - LABEL_H, MC + w / 2 + 3, base + 2];
}

/** The angles a ring can use: all of it but the arc under the ring names at 12 o'clock. */
function freeArc(r: number): [number, number] {
  const half = ((nameBox(0)[2] - MC + 14) / r) * (180 / Math.PI);
  return [Math.min(90, half), 360 - Math.min(90, half)];
}

/** The project page's map: open initiatives on the ring of their phase, marked by what is happening to them. */
export function orbitMapOf(data: ProjectData, { paused }: { paused: boolean }): OrbitMap {
  const rings: { i: Initiative; mark: BodyMark }[][] = PHASES.map(() => []);
  for (const i of data.initiatives) {
    const hold = i.status.toLowerCase() === "on hold";
    const mark: BodyMark = tocaFor(data.te_toca.items, i.title) ? "owner" : !paused && runFor(data.running, i.key) ? "agent" : hold ? "hold" : "still";
    rings[phaseOf(i)]!.push({ i, mark });
  }
  const KEEP: Record<BodyMark, number> = { owner: 0, agent: 1, hold: 2, still: 3, more: 4 };
  const bodies: Body[] = [];
  rings.forEach((on, phase) => {
    if (on.length === 0) return;
    const r = PHASE_RADIUS[phase];
    const [lo, hi] = freeArc(r);
    const step = (BODY_NEED / r) * (180 / Math.PI);
    const cap = Math.max(1, Math.floor((hi - lo) / step) + 1);
    let shown = on;
    let folded = 0;
    if (on.length > cap) {
      const ranked = [...on].sort((a, b) => KEEP[a.mark] - KEEP[b.mark]);
      shown = ranked.slice(0, cap - 1);
      folded = on.length - shown.length;
    }
    const n = shown.length + (folded ? 1 : 0);
    let start = PHASE_BASE[phase] - ((n - 1) * step) / 2;
    start = Math.max(lo, Math.min(start, hi - (n - 1) * step));
    const place = (k: number) => {
      const angle = round(start + k * step);
      const [x, y] = polar(MC, MC, r, angle);
      return { angle, x: round(x), y: round(y) };
    };
    shown.forEach(({ i, mark }, k) => bodies.push({ id: i.key, key: i.key, title: i.title, phase, ...place(k), mark, label: null, folded: 0 }));
    if (folded) bodies.push({ id: `+${phase}`, key: `+${folded}`, title: `${folded} más en ${PHASES[phase]}`, phase, ...place(n - 1), mark: "more", label: null, folded });
  });

  // Keys: the most pressing first, away from the core when there is room, never over a body, a name or another key.
  const half = (b: Body) => (b.mark === "agent" ? 12 : b.mark === "owner" ? 9 : 6);
  const taken: Box2[] = [
    [MC - 16, MC - 16, MC + 16, MC + 16],
    ...PHASES.map((_, p) => nameBox(p)),
    ...bodies.map((b): Box2 => [b.x - half(b), b.y - half(b), b.x + half(b), b.y + half(b)]),
  ];
  const order = [...bodies].sort((a, b) => KEEP[a.mark] - KEEP[b.mark]);
  for (const b of order) {
    if (b.mark === "more") continue;
    const w = b.key.length * MONO_W;
    const h = half(b);
    const below: [BodyLabel, Box2] = [{ x: b.x, y: b.y + h + 4 + LABEL_H, anchor: "middle" }, [b.x - w / 2, b.y + h + 4, b.x + w / 2, b.y + h + 4 + LABEL_H]];
    const above: [BodyLabel, Box2] = [{ x: b.x, y: b.y - h - 4, anchor: "middle" }, [b.x - w / 2, b.y - h - 4 - LABEL_H, b.x + w / 2, b.y - h - 4]];
    const right: [BodyLabel, Box2] = [{ x: b.x + h + 5, y: b.y + 3.5, anchor: "start" }, [b.x + h + 5, b.y - 5, b.x + h + 5 + w, b.y + 5]];
    const left: [BodyLabel, Box2] = [{ x: b.x - h - 5, y: b.y + 3.5, anchor: "end" }, [b.x - h - 5 - w, b.y - 5, b.x - h - 5, b.y + 5]];
    const vert = b.y >= MC ? [below, above] : [above, below];
    const side = b.x >= MC ? [right, left] : [left, right];
    const tries = Math.abs(b.x - MC) > Math.abs(b.y - MC) ? [side[0]!, ...vert, side[1]!] : [vert[0]!, side[0]!, side[1]!, vert[1]!];
    for (const [label, box] of tries) {
      const inside = box[0] >= 2 && box[1] >= 2 && box[2] <= MAP_SIZE - 2 && box[3] <= MAP_SIZE - 2;
      if (!inside || taken.some((t) => overlaps(box, t))) continue;
      b.label = { x: round(label.x), y: round(label.y), anchor: label.anchor };
      taken.push(box);
      break;
    }
  }
  return { bodies, names: PHASES.map((_, phase) => ({ phase, x: MC, y: MC - PHASE_RADIUS[phase] + RING_NAME_DROP })) };
}
