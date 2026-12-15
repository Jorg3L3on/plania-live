import Link from "next/link";
import type { CSSProperties, ReactNode } from "react";
import { IDEA_STAGE_LABELS, RAIL_LABELS } from "@/lib/rail";
import { funnelOf, type ProjectLike, type Run, type Stuck, type Waiting } from "@/lib/insight";
import { CheckIcon } from "./icons";
import { Elapsed, LocalTime } from "./local-time";
import { TE_TOCA_VERBS } from "@/lib/rail";

const nf = new Intl.NumberFormat("es");
const i = (n: number) => ({ "--i": n }) as CSSProperties;

export function Tile({ label, value, order, children }: { label: string; value: number; order: number; children: ReactNode }) {
  return (
    <div className="lt-tile lt-rise" style={i(order)}>
      <dt className="cor-label">{label}</dt>
      <dd className="cor-figure">{nf.format(value)}</dd>
      <dd className="cor-cap">{children}</dd>
    </div>
  );
}

/** «Te toca» across projects: the first thing that waits in full, the rest as lines. Answered in Plania, never here. */
export function Inbox({ items, count, more }: { items: Waiting[]; count: number; more: number }) {
  if (count === 0) {
    return (
      <section className="lt-card lt-rise" style={i(3)} aria-labelledby="te-toca-h">
        <h2 id="te-toca-h" className="cor-label">
          Te toca · 0
        </h2>
        <p className="lt-quiet">
          <CheckIcon size={16} />
          Nada te espera. Plania sigue sola.
        </p>
      </section>
    );
  }
  const [first, ...rest] = items;
  return (
    <section className="lt-card you lt-rise" style={i(3)} aria-labelledby="te-toca-h">
      <h2 id="te-toca-h" className="cor-label amber">
        Te toca · {count}
      </h2>
      {first && (
        <>
          <p className="lt-you-title">{first.title}</p>
          <p className="cor-cap">
            {TE_TOCA_VERBS[first.kind]} · {first.project} · {RAIL_LABELS[first.column]}
          </p>
        </>
      )}
      {rest.length > 0 && (
        <div className="lt-you-more">
          {rest.map((w, n) => (
            <Link key={n} href={`/p/${w.slug}#te-toca`} data-row>
              <span aria-hidden className="cor-you flat" />
              <span className="min-w-0 flex-1">
                <b className="font-medium">{w.title}</b>
                <span className="cor-cap block">
                  {TE_TOCA_VERBS[w.kind]} · {w.project}
                </span>
              </span>
            </Link>
          ))}
        </div>
      )}
      {more > 0 && <p className="cor-cap">y {more} más que Plania no detalla</p>}
      <div className="lt-you-foot">
        <span>Se responde en Plania.</span>
        {first && (
          <Link href={`/p/${first.slug}#te-toca`} data-row>
            Ver en {first.project} →
          </Link>
        )}
      </div>
    </section>
  );
}

/** Agents at work, each with its own clock. */
export function Runs({ runs }: { runs: Run[] }) {
  const live = runs.filter((r) => !r.paused);
  return (
    <section className={`lt-card lt-rise${live.length ? " live" : ""}`} style={i(4)} aria-labelledby="en-marcha-h">
      <h2 id="en-marcha-h" className={`cor-label${live.length ? " violet" : ""}`}>
        En marcha · {live.length}
      </h2>
      {live.length === 0 ? (
        <p className="cor-text">Ningún agente trabajando ahora.</p>
      ) : (
        live.map((r) => (
          <Link key={`${r.slug}-${r.task_key}-${r.agent}`} href={`/p/${r.slug}`} className="lt-run" data-row>
            <span aria-hidden className="cor-agent" />
            <span className="lt-run-text">
              <b className="font-medium">{r.agent}</b> <span className="cor-key">{r.task_key}</span>
              <span className="cor-cap block cor-ellipsis">
                {r.about ?? r.project} · desde las <LocalTime iso={r.since} />
              </span>
            </span>
            <Elapsed since={r.since} label={`Tiempo de ${r.agent} en ${r.task_key}`} className="lt-clock" />
          </Link>
        ))
      )}
    </section>
  );
}

/** What has not moved in a while. Quiet on purpose: it is a hint to look in Plania, not an alarm. */
export function StuckCard({ stuck }: { stuck: (Stuck & { slug: string; project: string })[] }) {
  if (stuck.length === 0) return null;
  return (
    <section className="lt-card" aria-labelledby="quieto-h">
      <h2 id="quieto-h" className="cor-label lt-bad">
        Sin moverse · {stuck.length}
      </h2>
      <ul className="lt-lines">
        {stuck.map((s, n) => (
          <li key={n}>
            <Link href={`/p/${s.slug}`} className="hover:underline" data-row>
              <b className="font-medium text-[var(--cor-text)]">{s.project}</b> {s.line}
            </Link>
          </li>
        ))}
      </ul>
    </section>
  );
}

/** Ideas by stage across projects, as five bars. */
export function Funnel({ projects }: { projects: ProjectLike[] }) {
  const funnel = funnelOf(projects);
  const max = Math.max(1, ...funnel.stages.map((s) => s.count));
  const top = Math.max(...funnel.stages.map((s) => s.count));
  const summary = `${funnel.total} ${funnel.total === 1 ? "abierta" : "abiertas"}${funnel.fromLight ? ` · ${funnel.fromLight} desde Light` : ""}`;
  return (
    <section className="lt-card" aria-labelledby="funnel-h">
      <div className="lt-card-head">
        <h2 id="funnel-h" className="cor-label">
          Ideas en camino
        </h2>
        <span className="cor-cap">{summary}</span>
      </div>
      <div
        className="lt-bars"
        role="img"
        aria-label={`Ideas por etapa: ${funnel.stages.map((s) => `${IDEA_STAGE_LABELS[s.stage]} ${s.count}`).join(", ")}.`}
      >
        {funnel.stages.map((s, n) => (
          <span
            key={s.stage}
            className={s.count > 0 ? (s.count === top ? "on top" : "on") : undefined}
            style={{ height: s.count > 0 ? `${Math.max(14, (s.count / max) * 100)}%` : "6%", "--i": n } as CSSProperties}
          />
        ))}
      </div>
      <div className="lt-bars-labels" aria-hidden>
        {funnel.stages.map((s) => (
          <span key={s.stage}>
            {IDEA_STAGE_LABELS[s.stage].slice(0, 7)} {s.count}
          </span>
        ))}
      </div>
    </section>
  );
}
