import Link from "next/link";
import type { CSSProperties, ReactNode } from "react";
import { IDEA_STAGE_SHORT, runsOverflow } from "@/lib/corriente-view";
import { IDEA_STAGE_LABELS, RAIL_LABELS, TE_TOCA_VERBS } from "@/lib/rail";
import { standing, STATUS_WORDS, waitingHref, type AnswerView } from "@/lib/answers";
import { funnelOf, groupWaiting, type ProjectLike, type Run, type Stuck, type Waiting } from "@/lib/insight";
import { CardPhoto } from "./card-photo";
import { AskIcon, CheckIcon, HandIcon, PlanIcon, ShipIcon } from "./icons";
import { Elapsed, LocalTime, ShortAge, TodayLabel } from "./local-time";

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

type Kind = Waiting["kind"];
const KIND_ICON: Record<Kind, (p: { size?: number; className?: string }) => ReactNode> = {
  question: AskIcon,
  plan: PlanIcon,
  delivery: ShipIcon,
  step: HandIcon,
};
const KIND_ORDER: Kind[] = ["delivery", "step", "question", "plan"];
/** «Qué haces», in a whole phrase. */
const KIND_TASK: Record<Kind, string> = {
  question: "Responder una pregunta",
  plan: "Aprobar un plan",
  delivery: "Aceptar una entrega",
  step: "Hacerlo tú, a mano",
};
/** How many rows a project shows under «Después» before «y N más». */
const ROWS_PER_PROJECT = 4;
/** A title longer than this is set smaller: Plania's titles can be a whole note. */
const LONG_TITLE = 70;

export function KindIcon({ kind, size = 16 }: { kind: Kind; size?: number }) {
  const Glyph = KIND_ICON[kind];
  return <Glyph size={size} className="lt-kind" />;
}

const things = (n: number) => (n === 1 ? "1 cosa" : `${n} cosas`);
/** What to call a waiting thing: its work's name when Plania sends it (v3), else its own title. */
const headOf = (w: Waiting) => w.about ?? w.title;

/**
 * The hero. When something waits on the owner: the first «Te toca» in full (what, where, what you do), and a button
 * that says where it goes: its card, where the owner answers it. The rest waits below, by project (`WaitingList`).
 * When nothing does: the snapshot's headline and a calm line.
 */
export function TocaHero({
  items,
  count,
  headline,
  answers,
}: {
  items: Waiting[];
  count: number;
  more: number;
  answers: AnswerView[];
  headline: { primary: string; waiting: string } | null;
}) {
  const first = items[0];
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
  const projects = new Set(items.map((w) => w.slug)).size;
  const here = items.filter((w) => w.slug === first.slug).length;
  const after = count - 1;
  const answered = standing(answers, first.card);
  const open = !!first.card?.actions.length && !answered;
  const photos = first.card?.photos.filter((f) => !f.old && f.viewport === "phone").slice(0, 3) ?? [];
  return (
    <section className="lt-glass lt-toca lt-rise" style={i(1)} aria-labelledby="toca-h">
      <div className="lt-toca-head">
        <span className="cor-label amber lt-toca-label">
          <span aria-hidden className="cor-you" />
          <span>
            Te toca · {things(count)}
            {projects > 1 && ` en ${projects} proyectos`}
          </span>
        </span>
        {headline?.primary && <span className="cor-label lt-desk">{headline.primary}</span>}
      </div>
      <div className="lt-toca-where">
        <span className="lt-toca-chip">{first.project}</span>
        {first.key && <span className="cor-key">{first.key}</span>}
        <span className="lt-toca-kind">
          <KindIcon kind={first.kind} />
          Etapa {RAIL_LABELS[first.column]}
        </span>
      </div>
      <h1 id="toca-h" className={`lt-toca-title${headOf(first).length > LONG_TITLE ? " long" : ""}`}>
        {headOf(first)}
      </h1>
      {first.about && <p className="lt-toca-text lt-toca-said">{first.title}</p>}
      <dl className="lt-toca-facts">
        <div>
          <dt className="cor-label">Qué haces</dt>
          <dd>{KIND_TASK[first.kind]}</dd>
        </div>
        <div>
          <dt className="cor-label">Dónde</dt>
          <dd>{open ? "Aquí mismo" : "Plania, en tu Mac"}</dd>
        </div>
        <div>
          <dt className="cor-label">En {first.project}</dt>
          <dd>{here === 1 ? "Solo esto" : `${things(here)} te esperan`}</dd>
        </div>
        {first.since && (
          <div className="wait">
            <dt className="cor-label">Esperando</dt>
            <dd>
              <ShortAge iso={first.since} />
            </dd>
          </div>
        )}
      </dl>
      {photos.length > 0 && (
        <div className="lt-toca-photos" aria-hidden>
          {photos.map((f) => (
            <CardPhoto key={f.id} photo={f} />
          ))}
        </div>
      )}
      <div className="lt-toca-foot">
        <div className="lt-toca-go">
          <Link href={waitingHref(first.slug, first.card)} className="cor-btn primary" data-row>
            {open ? "Revisar y responder" : first.card ? "Ver de qué se trata" : `Abrir ${first.project}`} <span aria-hidden>→</span>
          </Link>
          {answered ? <span className="lt-cap">Ya respondiste · {STATUS_WORDS[answered.status]}</span> : !open && <span className="lt-cap">Se responde en Plania, en tu Mac.</span>}
        </div>
        {after > 0 && (
          <a href="#despues" className="lt-toca-next lt-desk">
            Después: {after} más ↓
          </a>
        )}
      </div>
    </section>
  );
}

/**
 * Everything that waits after the hero's first thing, by project: a header that opens the project, one row per
 * thing with what the owner does, and what Plania counted but did not list.
 */
export function WaitingList({ items, more, answers }: { items: Waiting[]; more: number; answers: AnswerView[] }) {
  const rest = items.slice(1);
  if (rest.length === 0 && more === 0) return null;
  const groups = groupWaiting(rest);
  const kinds = KIND_ORDER.filter((k) => rest.some((w) => w.kind === k));
  return (
    <section id="despues" className="lt-wait lt-rise" style={i(2)} aria-labelledby="despues-h">
      <h2 id="despues-h" className="cor-label">
        Después
      </h2>
      {groups.map((g) => {
        const shown = g.items.slice(0, ROWS_PER_PROJECT);
        const hidden = g.items.length - shown.length;
        const same = g.slug === items[0]?.slug;
        return (
          <div key={g.slug} className="lt-glass flat lt-wait-group">
            <div className="lt-wait-head">
              <span className="lt-wait-name">
                <span className="lt-toca-chip">{g.project}</span>
                <span className="lt-cap">{same ? `${things(g.items.length)} más aquí` : things(g.items.length)}</span>
              </span>
              <Link href={`/p/${g.slug}#te-toca`} className="lt-wait-open">
                Abrir {g.project} <span aria-hidden>→</span>
              </Link>
            </div>
            <ul>
              {shown.map((w, n) => (
                <li key={n}>
                  <Link href={waitingHref(w.slug, w.card)} className="lt-wait-row" data-row>
                    <KindIcon kind={w.kind} size={18} />
                    <span className="lt-wait-text">
                      <span className="lt-wait-title">{headOf(w)}</span>
                      {w.about && <span className="lt-wait-said">{w.title}</span>}
                      <span className="lt-cap">
                        {standing(answers, w.card) ? "Ya respondiste" : TE_TOCA_VERBS[w.kind]}
                        {w.key && ` · ${w.key}`}
                        {w.since ? (
                          <>
                            {" · "}
                            <ShortAge iso={w.since} />
                          </>
                        ) : (
                          ` · etapa ${RAIL_LABELS[w.column]}`
                        )}
                      </span>
                    </span>
                    <span aria-hidden className="lt-wait-go">
                      ›
                    </span>
                  </Link>
                </li>
              ))}
            </ul>
            {hidden > 0 && (
              <Link href={`/p/${g.slug}#te-toca`} className="lt-cap lt-wait-hidden">
                y {hidden} más en {g.project} →
              </Link>
            )}
          </div>
        );
      })}
      {more > 0 && <p className="lt-cap lt-wait-hidden">y {more} más que Plania no detalla</p>}
      {kinds.length > 1 && (
        <p className="lt-wait-legend lt-desk" aria-hidden>
          {kinds.map((k) => (
            <span key={k}>
              <KindIcon kind={k} size={14} />
              {TE_TOCA_VERBS[k]}
            </span>
          ))}
        </p>
      )}
    </section>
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
