// The project page's orbit map («cristal ambiente»): four thin rings, one per phase (Plan outermost, Publicar next to the
// core), each open initiative a body on the ring of its phase. A haloed accent dot is an agent working it, the amber
// rhombus is something waiting on the owner, a hollow dot is on hold. Places come from lib/orbitas.ts; colours only
// from tokens (orbitas.css), so the map reads in both themes. A picture: the list beside it says the same in words.
import type { ProjectData } from "@/contract/light-contract";
import { MAP_SIZE, PHASE_RADIUS, PHASES, orbitMapOf, runFor, type Body } from "@/lib/orbitas";

const C = MAP_SIZE / 2;

/** Sizes on the 300 px stage: the phone draws the same stage at 140 px, so its marks are drawn larger. */
const SIZES = {
  large: { ring: 1, dash: "2 6", core: 14, you: 12, youR: 2, agent: 6, halo: 12, dot: 5, hold: 1.5, more: 8 },
  small: { ring: 2, dash: "2 8", core: 16, you: 20, youR: 3, agent: 10, halo: 20, dot: 9, hold: 3, more: 12 },
} as const;

/** The map in one sentence, for whoever cannot see it. */
function mapLabel(data: ProjectData, paused: boolean, bodies: Body[]): string {
  if (bodies.length === 0) return `Mapa de órbitas: sin iniciativas abiertas${paused ? ", en pausa" : ""}`;
  const parts = bodies.map((b) => {
    if (b.mark === "more") return b.title;
    const where = `${b.key} en ${PHASES[b.phase]}`;
    if (b.mark === "owner") return `${where} y te espera`;
    if (b.mark === "agent") return `${where} con ${runFor(data.running, b.key)?.agent ?? "un agente"}`;
    if (b.mark === "hold") return `${where}, en espera`;
    return where;
  });
  return `${paused ? "En pausa. " : ""}Mapa de órbitas: ${parts.join(", ")}`;
}

function Mark({ b, s }: { b: Body; s: (typeof SIZES)[keyof typeof SIZES] }) {
  if (b.mark === "owner") {
    const h = s.you / 2;
    return <rect className="you" x={b.x - h} y={b.y - h} width={s.you} height={s.you} rx={s.youR} transform={`rotate(45 ${b.x} ${b.y})`} />;
  }
  if (b.mark === "agent") {
    return (
      <g>
        <circle className="halo" cx={b.x} cy={b.y} r={s.halo} />
        <circle className="pulse" cx={b.x} cy={b.y} r={s.halo} />
        <circle className="agent" cx={b.x} cy={b.y} r={s.agent} />
      </g>
    );
  }
  if (b.mark === "hold") return <circle className="hold" cx={b.x} cy={b.y} r={s.dot} strokeWidth={s.hold} />;
  if (b.mark === "more") return <circle className="more" cx={b.x} cy={b.y} r={s.more} strokeWidth={s.ring} />;
  return <circle className="still" cx={b.x} cy={b.y} r={s.dot} />;
}

export function OrbitMap({ data, paused, small = false, className }: { data: ProjectData; paused: boolean; small?: boolean; className?: string }) {
  const { bodies, names } = orbitMapOf(data, { paused });
  const s = small ? SIZES.small : SIZES.large;
  const px = small ? 140 : MAP_SIZE;
  return (
    <svg
      role="img"
      aria-label={mapLabel(data, paused, bodies)}
      width={px}
      height={px}
      viewBox={`0 0 ${MAP_SIZE} ${MAP_SIZE}`}
      className={["lt-orb", small && "small", paused && "paused", className].filter(Boolean).join(" ")}
    >
      {PHASE_RADIUS.map((r, p) => (
        <circle key={r} className="ring" cx={C} cy={C} r={r} strokeWidth={s.ring} strokeDasharray={p === 0 ? s.dash : undefined} />
      ))}
      <circle className="core" cx={C} cy={C} r={s.core} strokeWidth={s.ring} />
      {!small && (
        <g className="names">
          {names.map((n) => (
            <text key={n.phase} x={n.x} y={n.y}>
              {PHASES[n.phase].toUpperCase()}
            </text>
          ))}
        </g>
      )}
      {bodies.map((b) => (
        <Mark key={b.id} b={b} s={s} />
      ))}
      {!small && (
        <g className="keys">
          {bodies.map((b) =>
            b.mark === "more" ? (
              <text key={b.id} x={b.x} y={b.y + 3.5} textAnchor="middle" className="more-n">
                {b.key}
              </text>
            ) : b.label ? (
              <text key={b.id} x={b.label.x} y={b.label.y} textAnchor={b.label.anchor}>
                {b.key}
              </text>
            ) : null,
          )}
        </g>
      )}
    </svg>
  );
}
