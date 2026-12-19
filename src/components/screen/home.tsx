import Link from "next/link";
import type { CSSProperties, ReactNode } from "react";
import { IDEA_STAGE_SHORT, pagerMarks, runsOverflow } from "@/lib/corriente-view";
import { IDEA_STAGE_LABELS, RAIL_LABELS, TE_TOCA_VERBS } from "@/lib/rail";
import { funnelOf, type ProjectLike, type Run, type Stuck, type Waiting } from "@/lib/insight";
import { CheckIcon } from "./icons";
import { Elapsed, LocalTime, TodayLabel } from "./local-time";

const nf = new Intl.NumberFormat("es");
const i = (n: number) => ({ "--i": n }) as CSSProperties;

/** One of the three totals: a thin numeral over its name, and today's change under both. */
export function Total({ label, value, order, children }: { label: string; value: number; order: number; children: ReactNode }) {
  return (
    <div className="lt-total lt-rise" style={i(order)}>
      <dt className="lt-cap">{label}</dt>
      <dd className="cor-figure">{nf.format(value)}</dd>
      <dd className="cor-cap">{children}</dd>
    </div>
  );
}

/**
 * The hero. When something waits on the owner: the first «Te toca» in full (what, where), the rest as short lines,
 * the way to its project and the reminder that it is answered in Plania. When nothing does: the snapshot's headline
 * and a calm line. Light never answers anything itself.
 */
export function TocaHero({
  items,
  count,
  more,
  headline,
}: {
  items: Waiting[];
  count: number;
  more: number;
  headline: { primary: string; waiting: string } | null;
}) {
  const [first, ...rest] = items;
  if (count === 0 || !first) {
    return (
      <section className="lt-glass lt-toca calm lt-rise" style={i(1)} aria-labelledby="toca-h">
        <span className="cor-label">
          Ahora
          <TodayLabel />
        </span>
        <h1 id="toca-h" className="lt-toca-title">
          {headline?.primary || "Todo en calma"}
        </h1>
        {count > 0 ? (
          <p className="lt-toca-text cor-amber">
            {count === 1 ? "1 cosa te espera" : `${count} cosas te esperan`} en Plania, sin detalle en la foto.
          </p>
        ) : (
          <p className="lt-quiet lt-toca-text">
            <CheckIcon size={16} />
            Nada te espera. Plania sigue sola.
          </p>
        )}
      </section>
    );
  }
  const next = rest.find((w) => w.slug !== first.slug) ?? rest[0];
  return (
    <section className="lt-glass lt-toca lt-rise" style={i(1)} aria-labelledby="toca-h">
      <div className="lt-toca-head">
        <span className="cor-label amber lt-toca-label">
          <span aria-hidden className="cor-you" />
          <span>
            Te toca · 1 de {count}
            <span className="lt-desk"> · {TE_TOCA_VERBS[first.kind]}</span>
          </span>
        </span>
        <span className="cor-label lt-desk">
          {first.project} · etapa {RAIL_LABELS[first.column]}
        </span>
      </div>
      <h1 id="toca-h" className="lt-toca-title">
        {first.title}
      </h1>
      <p className="lt-cap lt-phone">
        {TE_TOCA_VERBS[first.kind]} · {first.project} · etapa {RAIL_LABELS[first.column]}
      </p>
      {headline?.primary && <p className="lt-toca-text lt-desk">{headline.primary}</p>}
      {(rest.length > 0 || more > 0) && (
        <ul className="lt-toca-rest lt-desk">
          {rest.map((w, n) => (
            <li key={n}>
              <Link href={`/p/${w.slug}#te-toca`} data-row>
                <span aria-hidden className="cor-you flat" />
                <span className="lt-mono lt-toca-verb">{TE_TOCA_VERBS[w.kind]}</span>
                <span className="cor-body cor-ellipsis">
                  «{w.title}» · {w.project}
                </span>
              </Link>
            </li>
          ))}
          {more > 0 && (
            <li className="lt-toca-more">
              <span aria-hidden className="cor-dot" />
              <span className="cor-body">y {more} más que Plania no detalla</span>
            </li>
          )}
        </ul>
      )}
      <div className="lt-toca-foot">
        <div className="lt-toca-go">
          <Link href={`/p/${first.slug}#te-toca`} className="cor-btn primary" data-row>
            Ver el proyecto <span aria-hidden>→</span>
          </Link>
          <span className="lt-cap">Se responde en Plania. Light solo avisa.</span>
        </div>
        {next && (
          <Link href={`/p/${next.slug}#te-toca`} className="lt-toca-next lt-desk">
            Siguiente · {next.project} →
          </Link>
        )}
      </div>
    </section>
  );
}

/** Marks under the hero when several things wait: the first one wide and amber. Decoration; the count is in the label. */
export function Pager({ count }: { count: number }) {
  const marks = pagerMarks(count);
  if (marks === 0) return null;
  return (
    <div className="lt-pager" aria-hidden>
      {Array.from({ length: marks }, (_, n) => (
        <span key={n} className={n === 0 ? "on" : undefined} />
      ))}
    </div>
  );
}

/** Agents at work, each with its own clock. `compact` is the phone's: two rows, the rest as one line. */
export function Runs({ runs, compact = false }: { runs: Run[]; compact?: boolean }) {
  const live = runs.filter((r) => !r.paused);
  const shown = compact ? live.slice(0, 2) : live;
  const overflow = compact ? runsOverflow(live.slice(2)) : null;
  return (
    <section className={`lt-runs${compact ? " compact" : ""}`} aria-labelledby={compact ? "en-marcha-m" : "en-marcha-h"}>
      <div className="lt-runs-head">
        <h2 id={compact ? "en-marcha-m" : "en-marcha-h"} className={`cor-label${live.length ? " acc" : ""}`}>
          En marcha · {live.length}
        </h2>
        {overflow && <span className="lt-cap">{overflow}</span>}
      </div>
      {live.length === 0 ? (
        <p className="lt-cap">Ningún agente trabajando ahora.</p>
      ) : (
        shown.map((r) => (
          <Link key={`${r.slug}-${r.task_key}-${r.agent}`} href={`/p/${r.slug}`} className="lt-run" data-row={compact ? undefined : true}>
            <span aria-hidden className="cor-agent" />
            <span className="lt-run-text">
              <b className="font-semibold">{r.agent}</b> <span className="cor-key">{r.task_key}</span>
              {!compact && (
                <span className="lt-cap block cor-ellipsis">
                  {r.about ?? r.project} · desde las <LocalTime iso={r.since} />
                </span>
              )}
            </span>
            <Elapsed since={r.since} label={`Tiempo de ${r.agent} en ${r.task_key}`} className="lt-clock" />
          </Link>
        ))
      )}
    </section>
  );
}

/** What has not moved in a while. Quiet on purpose: it is a hint to look in Plania, not an alarm. */
export function StuckList({ stuck }: { stuck: (Stuck & { slug: string; project: string })[] }) {
  if (stuck.length === 0) return null;
  return (
    <section className="lt-stuck" aria-labelledby="quieto-h">
      <h2 id="quieto-h" className="cor-label bad">
        Sin moverse · {stuck.length}
      </h2>
      <ul>
        {stuck.map((s, n) => (
          <li key={n}>
            <Link href={`/p/${s.slug}`} data-row>
              <b>{s.project}</b> <span className="cor-body">{s.line}</span>
            </Link>
          </li>
        ))}
      </ul>
    </section>
  );
}

/** Ideas by stage across projects, as five numerals, and how many came from Light. */
export function IdeasOnTheWay({ projects }: { projects: ProjectLike[] }) {
  const funnel = funnelOf(projects);
  return (
    <section className="lt-funnel" aria-labelledby="funnel-h">
      <div className="lt-funnel-head">
        <h2 id="funnel-h" className="cor-label">
          Ideas en camino
        </h2>
        {funnel.fromLight > 0 ? (
          <span className="lt-cap lt-good">{funnel.fromLight} desde Light</span>
        ) : (
          <span className="lt-cap">{funnel.total === 1 ? "1 abierta" : `${funnel.total} abiertas`}</span>
        )}
      </div>
      <dl className="lt-funnel-grid">
        {funnel.stages.map((s) => (
          <div key={s.stage}>
            <dt title={IDEA_STAGE_LABELS[s.stage]}>{IDEA_STAGE_SHORT[s.stage]}</dt>
            <dd>{nf.format(s.count)}</dd>
          </div>
        ))}
      </dl>
    </section>
  );
}
