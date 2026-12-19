import { IDEA_STAGE_LABELS } from "@/lib/rail";
import type { Funnel } from "@/lib/insight";
import type { IdeaView } from "./idea-views";
import { LocalTime } from "./local-time";

/** The ring's radius and its length, for the share of today's quota already spent. */
const R = 36;
const C = 2 * Math.PI * R;

/** Short names under the five bars (the full ones go in the chart's label). */
const SHORT: Record<Funnel["stages"][number]["stage"], string> = { idea: "Idea", research: "Invest.", design: "Diseño", planning: "Plan", ready: "Lista" };

/**
 * The Ideas page's left column, unboxed: today's quota as a ring and what is left, three thin numerals (left from
 * Light, still waiting for Plania, picked up), the ideas on their way through Plania's five stages, and the one quiet
 * line about what Light writes.
 */
export function IdeaFigures({ quota, ideas, funnel }: { quota: { used: number; limit: number; resetAt: string | null }; ideas: IdeaView[]; funnel: Funnel }) {
  const left = Math.max(0, quota.limit - quota.used);
  const share = Math.min(1, quota.used / quota.limit);
  const pending = ideas.filter((i) => i.status === "pending").length;
  const picked = ideas.filter((i) => i.status === "delivered" || i.status === "accepted").length;
  const top = Math.max(1, ...funnel.stages.map((s) => s.count));

  return (
    <>
      <div className="lt-qring">
        <svg role="img" aria-label={`${quota.used} de ${quota.limit} ideas hoy`} width="96" height="96" viewBox="0 0 96 96">
          <circle className="lt-qring-ticks" cx="48" cy="48" r="45" fill="none" strokeWidth="2" strokeDasharray="1 6" />
          <circle className="lt-qring-track" cx="48" cy="48" r={R} fill="none" strokeWidth="5" />
          {quota.used > 0 && (
            <circle
              className={left === 0 ? "lt-qring-fill bad" : "lt-qring-fill"}
              cx="48"
              cy="48"
              r={R}
              fill="none"
              strokeWidth="5"
              strokeLinecap="round"
              strokeDasharray={`${(share * C).toFixed(1)} ${C.toFixed(1)}`}
              transform="rotate(-90 48 48)"
            />
          )}
          <text x="48" y="50" textAnchor="middle" fontSize="26" fontWeight="300" fill="currentColor">
            {quota.used}
          </text>
          <text x="48" y="64" textAnchor="middle" fontSize="8" letterSpacing="1.4" fill="currentColor" opacity=".7" className="lt-qring-unit">
            DE {quota.limit} HOY
          </text>
        </svg>
        <div className="lt-qring-text">
          <b>{left === 0 ? "No te quedan ideas hoy" : `Te quedan ${left}`}</b>
          <span className="lt-cap">
            {quota.resetAt ? (
              <>
                La cuenta se reinicia a las <LocalTime iso={quota.resetAt} />
              </>
            ) : (
              `Tienes ${quota.limit} para las próximas 24 horas`
            )}
          </span>
        </div>
      </div>

      <dl className="lt-ideas-figs">
        <div>
          <dt className="lt-cap">{ideas.length === 1 ? "Dejada" : "Dejadas"}</dt>
          <dd className="cor-figure">{ideas.length}</dd>
        </div>
        <div>
          <dt className="lt-cap">{pending === 1 ? "Pendiente" : "Pendientes"}</dt>
          <dd className="cor-figure">{pending}</dd>
        </div>
        <div>
          <dt className="lt-cap">{picked === 1 ? "Recogida" : "Recogidas"}</dt>
          <dd className="cor-figure">{picked}</dd>
        </div>
      </dl>

      <section className="lt-way" aria-labelledby="camino-h">
        <div className="lt-way-head">
          <h2 id="camino-h" className="cor-label">
            Ideas en camino
          </h2>
          <span className="lt-cap">{funnel.total === 1 ? "1 abierta" : `${funnel.total} abiertas`}</span>
        </div>
        {funnel.total > 0 ? (
          <>
            <div className="lt-way-bars" role="img" aria-label={`Ideas por etapa: ${funnel.stages.map((s) => `${IDEA_STAGE_LABELS[s.stage]} ${s.count}`).join(", ")}`}>
              {funnel.stages.map((s, i) => (
                <span
                  key={s.stage}
                  className={s.count === 0 ? "empty" : s.count === top ? "top" : s.count * 2 >= top ? "mid" : undefined}
                  style={{ height: `${Math.max(7, (s.count / top) * 100)}%`, ["--i" as string]: i }}
                />
              ))}
            </div>
            <div className="lt-way-labels" aria-hidden>
              {funnel.stages.map((s) => (
                <span key={s.stage} title={IDEA_STAGE_LABELS[s.stage]}>
                  {SHORT[s.stage]}
                  <b>{s.count}</b>
                </span>
              ))}
            </div>
          </>
        ) : (
          <p className="lt-cap">Ninguna idea abierta en Plania ahora mismo.</p>
        )}
      </section>

      <p className="lt-cap lt-ideas-coda">Lo único que Light escribe para Plania es una idea. Tú decides allí qué pasa con ella.</p>
    </>
  );
}
