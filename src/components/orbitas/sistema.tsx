"use client";

// Plania's Panel orbits (plania/ui/src/components/orbitas/sistema.tsx and glifo.tsx), read-only for Light. Three
// rings around a core, each open thing a glyph on its ring, a comet tail behind what moved today. Drawn on a fixed
// stage and scaled to its box, so the geometry is Plania's at any size. The places come from lib/orbitas.ts.
import type { CSSProperties, KeyboardEvent } from "react";
import { RADIUS, RINGS, circlePath, edgeOf, newCorePath, type Estado, type Orbitas, type Punto, type Ring } from "@/lib/orbitas";

export const RING_NAMES: Record<Ring, string> = { now: "Ahora", next: "Siguiente", idea: "Ideas" };
export const ESTADOS: Record<Estado, string> = { moving: "se mueve", owner: "te espera", stopped: "en espera", queued: "en fila", idea: "idea", new: "nueva" };
/** Each state's one colour (corriente.css tokens). */
export const COLOR: Record<Estado, string> = { moving: "#a78bfa", owner: "#ffb454", stopped: "#ff7a7a", queued: "#9a9aa6", idea: "#6f6f7a", new: "#f4f4f6" };
const LIT: ReadonlySet<Estado> = new Set(["moving", "owner", "stopped", "new"]);
export const OWNER_HOT = "@owner";

export type Stage = { w: number; h: number; cx: number; cy: number; sx: number; sy: number };
export const STAGE: Stage = { w: 820, h: 700, cx: 410, cy: 352, sx: 1, sy: 1 };
const MARGIN_X = 118;
const MARGIN_Y = 58;
const stepOf = (v: number, max: number) => Math.round(Math.min(max, Math.max(1, v || 1)) * 20) / 20;
/** The stage for a box of this shape: a wide one draws the rings as ellipses (up to 1.85 wider), a tall one (a
 *  phone) stretches them down (up to twice as tall), so the names have room. */
export function stageFor(aspect: number): Stage {
  const sx = stepOf(((aspect * STAGE.h) / 2 - MARGIN_X) / RADIUS.idea, 1.85);
  const sy = sx > 1 ? 1 : stepOf((STAGE.w / (aspect || 1) / 2 - MARGIN_Y) / RADIUS.idea, 2);
  const w = Math.round(2 * (RADIUS.idea * sx + MARGIN_X));
  const h = Math.round(2 * (RADIUS.idea * sy + MARGIN_Y)) + 4;
  return { w, h, cx: w / 2, cy: h / 2 + 2, sx, sy };
}

/** The small line under a glyph's name. */
export function subOf(p: Punto, paused = false): string {
  if (p.folded) return "";
  if (p.estado === "stopped") return p.stoppedDays ? `en espera ${p.stoppedDays} d` : "en espera";
  if (p.estado === "idea") return "";
  if (p.estado === "new") return ESTADOS.new;
  const state = paused && p.estado === "moving" ? "en pausa" : ESTADOS[p.estado];
  if (p.total <= 1) return state;
  return `${p.done >= p.total ? "listo" : `${p.done} de ${p.total}`} · ${state}`;
}

type LabelAt = { at: "below" | "left" | "right" | "above"; w: number };
type Box = [number, number, number, number];
const SHORT = 11;
const hit = (a: Box, b: Box) => a[0] < b[2] && b[0] < a[2] && a[1] < b[3] && b[1] < a[3];
const RANK: Record<Estado, number> = { stopped: 1, moving: 2, new: 3, owner: 4, queued: 5, idea: 6 };

const at = (g: Stage, r: number, a: number): readonly [number, number] => [g.cx + r * g.sx * Math.sin((a * Math.PI) / 180), g.cy - r * g.sy * Math.cos((a * Math.PI) / 180)];
function arcOf(g: Stage, r: number, a0: number, a1: number): string {
  const [x0, y0] = at(g, r, a0);
  const [x1, y1] = at(g, r, a1);
  const f = (v: number) => Math.round(v * 100) / 100;
  return `M${f(x0)} ${f(y0)} A${f(r * g.sx)} ${f(r * g.sy)} 0 ${a1 - a0 > 180 ? 1 : 0} 1 ${f(x1)} ${f(y1)}`;
}
export const placeOf = (p: Punto, g: Stage): readonly [number, number] => at(g, RADIUS[p.ring], p.angle);

function boxOf(p: Punto, side: LabelAt["at"], w: number, k: number, g: Stage): Box {
  const [x, y] = placeOf(p, g);
  const r = p.size / 2;
  const h = (subOf(p) ? 34 : 19) * k;
  return side === "below" ? [x - w / 2, y + r + 6, x + w / 2, y + r + 6 + h]
    : side === "above" ? [x - w / 2, y - r - 6 - h, x + w / 2, y - r - 6]
    : side === "left" ? [x - r - 8 - w, y - h / 2, x - r - 8, y + h / 2]
    : [x + r + 8, y - h / 2, x + r + 8 + w, y + h / 2];
}
/** A name goes away from the centre: beside the glyph on the sides of a ring, above or below at the top and bottom. */
const sidesOf = (p: Punto, g: Stage): LabelAt["at"][] => {
  const [x, y] = placeOf(p, g);
  const nx = (x - g.cx) / (RADIUS[p.ring] * g.sx);
  const out: LabelAt["at"] = nx >= 0 ? "right" : "left";
  const inn: LabelAt["at"] = nx >= 0 ? "left" : "right";
  const vert: LabelAt["at"] = y >= g.cy ? "below" : "above";
  const vInn: LabelAt["at"] = y >= g.cy ? "above" : "below";
  return Math.abs(nx) > 0.5 ? [out, vert, vInn, inn] : [vert, out, inn, vInn];
};
const widthsOf = (p: Punto, k: number) => {
  const name = p.folded ? String(p.folded.length).length + 5 : p.title.length;
  const sub = subOf(p).length + 2;
  return [Math.max(sub * 7, Math.min(210, name * 7.3)) * k, Math.max(sub * 7, Math.min(name, SHORT) * 7.3) * k];
};
const inside = (b: Box, g: Stage) => b[0] >= 0 && b[1] >= 0 && b[2] <= g.w && b[3] <= g.h;

/** Every name that fits, the most important first, never over another name, a glyph, the core or off the stage. */
function labelsOf(walk: Punto[], selected: string | null, k: number, g: Stage): Map<string, LabelAt> {
  const glyphs = walk.map((p) => {
    const [x, y] = placeOf(p, g);
    const r = p.size / 2 + 2;
    return { id: p.id, box: [x - r, y - r, x + r, y + r] as Box };
  });
  const core = 72;
  const placed: Box[] = [[g.cx - core, g.cy - core, g.cx + core, g.cy + core]];
  const rank = (p: Punto) => (p.id === selected ? -1 : RANK[p.estado]);
  const shown = new Map<string, LabelAt>();
  for (const p of [...walk].sort((a, b) => rank(a) - rank(b) || b.size - a.size)) {
    let got: { box: Box; at: LabelAt } | null = null;
    for (const w of widthsOf(p, k)) {
      for (const side of sidesOf(p, g)) {
        const box = boxOf(p, side, w, k, g);
        const air = 4 * k;
        const roomy: Box = [box[0] - air, box[1] - air, box[2] + air, box[3] + air];
        if (!inside(box, g) || placed.some((b) => hit(roomy, b)) || glyphs.some((q) => q.id !== p.id && hit(box, q.box))) continue;
        got = { box, at: { at: side, w } };
        break;
      }
      if (got) break;
    }
    if (!got) continue;
    placed.push(got.box);
    shown.set(p.id, got.at);
  }
  return shown;
}
function peekOf(p: Punto, k: number, g: Stage): LabelAt {
  const w = widthsOf(p, k)[0]!;
  return { at: sidesOf(p, g).find((s) => inside(boxOf(p, s, w, k, g), g)) ?? "below", w };
}

function ringRoom(o: Orbitas, ring: Ring, a: number, k: number, names: Box[], g: Stage): number {
  const half = 56 * Math.min(k, 1.6) + 8;
  const tall = 12 * Math.min(k, 1.6) + 4;
  const r = RADIUS[ring];
  const pad = (half / r) * (180 / Math.PI);
  const onTail = o.puntos.some((p) => p.ring === ring && p.trail > 0 && (((p.angle - a) % 360) + 360) % 360 < p.trail + pad + (p.size / 2 / r) * (180 / Math.PI));
  if (onTail) return -Infinity;
  const [x, y] = at(g, r, a);
  return Math.min(
    Infinity,
    ...o.puntos.map((p) => {
      const [px, py] = placeOf(p, g);
      return Math.hypot(Math.max(0, Math.abs(px - x) - half), Math.max(0, Math.abs(py - y) - tall)) - p.size / 2;
    }),
    ...names.map((b) => Math.hypot(Math.max(0, b[0] - (x + half), x - half - b[2]), Math.max(0, b[1] - (y + tall), y - tall - b[3]))),
  );
}

/** Where the rings' names sit: on one axis like a ruler, at 12 o'clock when free, else the nearest free angle. */
function ringNamesAt(o: Orbitas, k: number, names: Box[], g: Stage): Record<Ring, number> {
  const tries = Array.from({ length: 37 }, (_, i) => (360 + (i % 2 ? 1 : -1) * Math.ceil(i / 2) * 10) % 360);
  const chip = (r: Ring, a: number): Box => {
    const [x, y] = at(g, RADIUS[r], a);
    const hw = 56 * Math.min(k, 1.6) + 4;
    const hh = 10 * Math.min(k, 1.6) + 3;
    return [x - hw, y - hh, x + hw, y + hh];
  };
  const apart = (a: number) => !hit(chip("now", a), chip("next", a)) && !hit(chip("next", a), chip("idea", a)) && !hit(chip("now", a), chip("idea", a));
  const shared = tries.find((a) => apart(a) && RINGS.every((r) => ringRoom(o, r, a, k, names, g) > 6));
  if (shared !== undefined) return { now: shared, next: shared, idea: shared };
  const taken: Box[] = [...names];
  const own = (r: Ring) => {
    let best = 0;
    let bestRoom = -Infinity;
    for (const a of tries) {
      const m = ringRoom(o, r, a, k, taken, g);
      if (m > 6) {
        best = a;
        break;
      }
      if (m > bestRoom) [best, bestRoom] = [a, m];
    }
    taken.push(chip(r, best));
    return best;
  };
  return { now: own("now"), next: own("next"), idea: own("idea") };
}

type Tail = { d: string; from: readonly [number, number]; to: readonly [number, number] };
function tailOf(p: Punto, g: Stage, all: Punto[]): Tail | null {
  if (!p.trail) return null;
  const r = RADIUS[p.ring];
  const deg = (px: number) => (px / r) * (180 / Math.PI);
  const end = p.angle - deg(p.size / 2 + 4);
  const behind = all
    .filter((q) => q !== p && q.ring === p.ring)
    .map((q) => ({ q, gap: (((p.angle - q.angle) % 360) + 360) % 360 }))
    .sort((a, b) => a.gap - b.gap)[0];
  const room = behind ? behind.gap - deg(p.size / 2 + 4) - deg(behind.q.size / 2 + 14) : p.trail;
  const len = Math.min(p.trail, room);
  if (len < 4) return null;
  return { d: arcOf(g, r, end - len, end), from: at(g, r, end - len), to: at(g, r, end) };
}

/** The order the arrow keys walk: each ring from the centre out, clockwise. */
export const walkOf = (o: Orbitas): Punto[] => RINGS.flatMap((r) => o.puntos.filter((p) => p.ring === r).sort((a, b) => a.angle - b.angle));

export function Sistema({
  o,
  selected,
  onSelect,
  paused,
  scale,
  hot,
  onHot,
  g,
  onToca,
}: {
  o: Orbitas;
  selected: string | null;
  onSelect: (id: string) => void;
  paused: boolean;
  scale: number;
  hot: string | null;
  onHot: (id: string | null) => void;
  g: Stage;
  onToca: () => void;
}) {
  const walk = walkOf(o);
  const sel = walk.find((p) => p.id === selected) ?? null;
  const tails = o.puntos.map((p) => tailOf(p, g, o.puntos)).filter((t): t is Tail => !!t);
  const onKey = (e: KeyboardEvent<HTMLButtonElement>, id: string) => {
    const step = e.key === "ArrowRight" || e.key === "ArrowDown" ? 1 : e.key === "ArrowLeft" || e.key === "ArrowUp" ? -1 : 0;
    if (!step || walk.length < 2) return;
    e.preventDefault();
    const i = walk.findIndex((p) => p.id === id);
    const next = walk[(i + step + walk.length) % walk.length]!;
    onSelect(next.id);
    const root = e.currentTarget.closest(".ob-sys");
    (root?.querySelector(`[data-id="${CSS.escape(next.id)}"]`) as HTMLElement | null)?.focus();
  };
  // Names keep their size on the page as the stage shrinks: they read at 12 px or more.
  const k = Math.min(2.2, Math.max(0.45, 1 / scale));
  const named = labelsOf(walk, selected, k, g);
  const nameBoxes = [...named].map(([id, l]) => boxOf(walk.find((p) => p.id === id)!, l.at, l.w, k, g));
  const angles = ringNamesAt(o, k, nameBoxes, g);
  const per = (r: Ring) => o.puntos.filter((p) => p.ring === r).reduce((n, p) => n + (p.folded ? p.folded.length : 1), 0);
  const hotP = hot ? (walk.find((p) => p.id === hot) ?? null) : null;
  const allOwner = hot === OWNER_HOT;
  const style = { width: g.w, height: g.h, transform: `scale(${scale})`, "--ob-k": k } as CSSProperties;
  const ring = (r: Ring, extra = 0): CSSProperties => ({ left: g.cx, top: g.cy, width: (RADIUS[r] * g.sx + extra) * 2, height: (RADIUS[r] * g.sy + extra) * 2 });
  return (
    <div
      className={["ob-sys", paused && "paused", (hotP || allOwner) && "has-hot"].filter(Boolean).join(" ")}
      role="group"
      aria-label="Lo abierto del proyecto en tres anillos: más cerca del centro, más cerca de salir"
      style={style}
      onMouseLeave={() => onHot(null)}
    >
      <div className="ob-glow" aria-hidden style={ring("next", 40)} />
      {RINGS.map((r) => (
        <div key={r} className={`ob-ring ${r} ${hotP?.ring === r ? "hot" : ""}`} aria-hidden style={ring(r)} />
      ))}
      {RINGS.map((r) => {
        const [x, y] = at(g, RADIUS[r], angles[r]);
        return (
          <span key={r} className={`ob-rn ${r}`} aria-hidden style={{ left: x, top: y }}>
            {RING_NAMES[r]}
            {per(r) > 0 && <em>{per(r)}</em>}
          </span>
        );
      })}

      <svg className="ob-lines" aria-hidden width={g.w} height={g.h}>
        <defs>
          {tails.map((t, i) => (
            <linearGradient key={i} id={`ob-tail-${i}`} gradientUnits="userSpaceOnUse" x1={t.from[0]} y1={t.from[1]} x2={t.to[0]} y2={t.to[1]}>
              <stop offset="0" stopColor="#a78bfa" stopOpacity="0" />
              <stop offset="1" stopColor="#a78bfa" stopOpacity="1" />
            </linearGradient>
          ))}
        </defs>
        {tails.map((t, i) => (
          <g key={i} stroke={`url(#ob-tail-${i})`}>
            <path d={t.d} className="tl soft" />
            <path d={t.d} className="tl line" />
          </g>
        ))}
      </svg>

      {/* The core answers first what waits on the owner (amber, opens «Te toca»), then what is under way. */}
      <div className={["ob-core", paused ? "paused" : walk.length === 0 ? "empty" : o.toca.length ? "toca" : "calm"].join(" ")} style={{ left: g.cx, top: g.cy }}>
        {paused ? (
          <>
            <b className="w">En pausa</b>
            <span>Se reanuda en Plania</span>
          </>
        ) : walk.length === 0 ? (
          <>
            <b className="w">Nada en curso</b>
            <span>Deja una idea abajo</span>
          </>
        ) : o.toca.length ? (
          <>
            <button
              type="button"
              className="ob-core-toca"
              onClick={onToca}
              onMouseEnter={() => onHot(OWNER_HOT)}
              onMouseLeave={() => onHot(null)}
              onFocus={() => onHot(OWNER_HOT)}
              onBlur={() => onHot(null)}
              aria-label={`${o.toca.length === 1 ? "Una cosa te espera" : `${o.toca.length} cosas te esperan`}: ver cuáles`}
            >
              <b>{o.toca.length}</b>
              <span>{o.toca.length === 1 ? "te espera" : "te esperan"}</span>
            </button>
            <i aria-hidden />
            <span className="mv">{o.core} en curso</span>
          </>
        ) : (
          <>
            <b>{o.core}</b>
            <span>en curso</span>
          </>
        )}
      </div>

      {sel &&
        (() => {
          const [x, y] = placeOf(sel, g);
          return <i className="ob-ret" aria-hidden style={{ left: x, top: y, width: sel.size + 16, height: sel.size + 16 }} />;
        })()}

      {walk.map((p, i) => {
        const [x, y] = placeOf(p, g);
        const isHot = p.id === hot || (allOwner && p.estado === "owner");
        const float = (p.id === hot || p.id === selected) && !named.has(p.id);
        const label = float ? peekOf(p, k, g) : (named.get(p.id) ?? null);
        return <Glifo key={p.id} p={p} x={x} y={y} i={i} selected={p.id === selected} hot={isHot} peek={float} label={label} onPick={onSelect} onKey={onKey} onHot={onHot} paused={paused} />;
      })}
    </div>
  );
}

/** One thing on the orbits: its edge split into its phases (done in its state's colour, the current one white, the rest
 *  dim); only what is alive glows. A real button: Tab reaches it, Enter picks it. */
function Glifo({
  p,
  x,
  y,
  i,
  selected,
  hot,
  peek,
  label,
  onPick,
  onKey,
  onHot,
  paused,
}: {
  p: Punto;
  x: number;
  y: number;
  i: number;
  selected: boolean;
  hot: boolean;
  peek: boolean;
  label: LabelAt | null;
  onPick: (id: string) => void;
  onKey: (e: KeyboardEvent<HTMLButtonElement>, id: string) => void;
  onHot: (id: string | null) => void;
  paused: boolean;
}) {
  const color = COLOR[p.estado];
  const s = p.size;
  const stroke = s >= 40 ? 3.6 : 2.8;
  const dashed = !!p.folded || p.estado === "idea";
  const edge = dashed ? { done: "", now: "", next: circlePath(s / 2, s / 2, s / 2 - stroke / 2 - 1) } : edgeOf(p.pasos, s, stroke);
  const core = p.folded ? "" : p.estado === "stopped" ? circlePath(s / 2, s / 2, s * 0.28) : p.forma === "new" ? newCorePath(s) : "";
  const sub = subOf(p, paused);
  const name = p.folded ? `${p.folded.length} más` : p.title;
  const style = { left: x, top: y, width: s, height: s, "--c": color, "--i": i } as CSSProperties;
  return (
    <button
      type="button"
      className={["ob-g", LIT.has(p.estado) ? "lit" : "", p.estado, `r-${p.ring}`, selected ? "sel" : "", hot ? "hot" : ""].filter(Boolean).join(" ")}
      style={style}
      aria-label={`${name}, ${p.folded ? ESTADOS.queued : sub || ESTADOS[p.estado]}`}
      aria-pressed={selected}
      data-id={p.id}
      onClick={() => onPick(p.id)}
      onKeyDown={(e) => onKey(e, p.id)}
      onMouseEnter={() => onHot(p.id)}
      onFocus={() => onHot(p.id)}
      onBlur={() => onHot(null)}
    >
      <svg aria-hidden width={s} height={s} className="ob-gs">
        <path d={edge.next} className={dashed ? "nx dash" : "nx"} strokeWidth={stroke} />
        <path d={edge.done} className="dn" strokeWidth={stroke} />
        <path d={edge.now} className="nw" strokeWidth={stroke} />
        {core && <path d={core} className="core" />}
      </svg>
      {(p.folded || p.estado === "stopped") && (
        <span className="ob-gi" aria-hidden>
          {p.folded ? `+${p.folded.length}` : "!"}
        </span>
      )}
      {label && (
        <span className={`ob-gl ${label.at}${peek ? " peek" : ""}`} aria-hidden>
          <span className="n" style={{ maxWidth: label.w }}>
            {name}
          </span>
          {sub && <span className="s">{sub}</span>}
        </span>
      )}
    </button>
  );
}

/** A small glyph for the legend, drawn like the real ones. */
function Mini({ estado }: { estado: Estado }) {
  const c = COLOR[estado];
  const dashed = estado === "idea";
  return (
    <svg className="ob-mini" width="18" height="18" viewBox="0 0 18 18" aria-hidden>
      {estado === "owner" && <circle cx="9" cy="9" r="8.2" fill="none" stroke={c} strokeOpacity="0.55" strokeWidth="1.2" />}
      <circle cx="9" cy="9" r="5.6" fill="none" stroke={dashed ? "rgba(255,255,255,.4)" : "rgba(255,255,255,.14)"} strokeWidth="2" strokeDasharray={dashed ? "1.5 2.6" : undefined} />
      {!dashed && estado !== "new" && <path d="M9 3.4 A5.6 5.6 0 0 1 14.3 10.8" fill="none" stroke={estado === "queued" ? "rgba(255,255,255,.55)" : c} strokeWidth="2" strokeLinecap="round" />}
      {estado === "stopped" && <circle cx="9" cy="9" r="2.4" fill={c} />}
      {estado === "new" && <path d="M9 5.5 Q9 9 12.5 9 Q9 9 9 12.5 Q9 9 5.5 9 Q9 9 9 5.5 Z" fill="#fff" />}
    </svg>
  );
}

const LEGEND_RINGS: Record<Ring, string> = { now: "se construye o espera tu visto bueno", next: "tiene plan y espera su turno", idea: "todavía se piensa" };
const LEGEND_STATES: Record<Estado, string> = { owner: "Te espera: se responde en Plania", moving: "Un agente lo trabaja ahora", stopped: "En espera: nadie lo mueve", queued: "En fila", idea: "Idea", new: "Nueva: la dejaste desde Light" };

export function Leyenda() {
  return (
    <div className="ob-legend">
      <section>
        <h3>Dónde está</h3>
        <ul>
          {RINGS.map((r) => (
            <li key={r}>
              <i className={`ob-legend-ring ${r}`} aria-hidden />
              <span>
                <b>{RING_NAMES[r]}</b>: {LEGEND_RINGS[r]}
              </span>
            </li>
          ))}
        </ul>
        <p>Más cerca del centro, más cerca de salir.</p>
      </section>
      <section>
        <h3>Cómo está</h3>
        <ul>
          {(["owner", "moving", "stopped", "queued", "idea", "new"] as const).map((e) => (
            <li key={e}>
              <Mini estado={e} />
              <span>{LEGEND_STATES[e]}</span>
            </li>
          ))}
        </ul>
        <p>El borde son sus fases; el blanco es la de ahora.</p>
      </section>
    </div>
  );
}
