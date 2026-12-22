import Link from "next/link";
import type { ReactNode } from "react";
import type { ProjectData } from "@/contract/light-contract";
import { standing, taskHref, waitingHref, type AnswerView } from "@/lib/answers";
import { IDEA_STAGES } from "@/lib/stages";
import { PHASES, phaseOf, runFor, statusWord } from "@/lib/orbitas";
import { IDEA_STAGE_LABELS, RAIL_LABELS, TE_TOCA_VERBS } from "@/lib/rail";
import { Elapsed, LocalTime, RelativeTime } from "./local-time";

type Initiative = ProjectData["initiatives"][number];
type TeTocaItem = ProjectData["te_toca"]["items"][number];

export const PR_STATE_LABELS: Record<NonNullable<Initiative["pr"]>["state"], string> = {
  open: "abierto",
  draft: "borrador",
  merged: "fusionado",
  closed: "cerrado",
};

/** A titled block: the mono micro-label over its content. */
export function Sect({ id, title, count, tone, children }: { id?: string; title: string; count?: number; tone?: "violet" | "amber"; children: ReactNode }) {
  return (
    <section className="lt-sect" id={id} aria-label={title}>
      <h2 className={`cor-label${tone ? ` ${tone}` : ""}`}>
        {title}
        {count !== undefined && ` · ${count}`}
      </h2>
      {children}
    </section>
  );
}

const openPrs = (initiatives: Initiative[]) => initiatives.filter((i) => i.pr && (i.pr.state === "open" || i.pr.state === "draft"));

/** «Ahora», the right column: what waits on the owner here, who works, the open PRs, what comes next. On a phone only
 *  «Te toca» stays here; who works and the PRs move into the map's card (WorkNow). */
export function NowPanel({ slug, data, paused, answers }: { slug: string; data: ProjectData; paused: boolean; answers: AnswerView[] }) {
  const { te_toca, running, initiatives, rail } = data;
  const prs = openPrs(initiatives);
  const first = te_toca.items[0];
  const working = !paused && running.length > 0;
  return (
    <aside className="lt-now lt-dim" aria-label="Ahora">
      {te_toca.count > 0 ? (
        <section className="lt-glass you lt-now-card lt-ptoca" id="te-toca" aria-labelledby="te-toca-h">
          <h2 id="te-toca-h" className="cor-label amber lt-ptoca-h">
            <span aria-hidden className="cor-you" />
            Te toca · {te_toca.count}
          </h2>
          {te_toca.items.map((t, n) => {
            const card = t.card ?? null;
            const answered = !!standing(answers, card);
            return (
            <div key={n} className={n > 0 ? "lt-ptoca-more" : "lt-ptoca-one"}>
              {/* A project stored before contract v3 has no about or key. */}
              <p className={n === 0 ? "lt-ptoca-title" : "lt-ptoca-next"}>{t.about ?? t.title}</p>
              {t.about && <p className="lt-ptoca-said">{t.title}</p>}
              <span className="lt-cap">
                {TE_TOCA_VERBS[t.kind]}
                {t.key && ` · ${t.key}`} · etapa {RAIL_LABELS[t.column]}
              </span>
              {card ? (
                <Link href={waitingHref(slug, card)} className={`cor-btn small ${n === 0 && card.actions.length && !answered ? "primary" : "secondary"} lt-ptoca-go`}>
                  {answered ? "Ya respondiste: ver" : card.actions.length ? "Revisar y responder" : "Ver de qué se trata"}
                </Link>
              ) : (
                <span className="lt-cap">Se responde en Plania, en tu Mac.</span>
              )}
            </div>
            );
          })}
          {te_toca.count > te_toca.items.length && <span className="lt-cap">y {te_toca.count - te_toca.items.length} más en Plania</span>}
        </section>
      ) : (
        <section className="lt-glass flat lt-now-card" id="te-toca" aria-labelledby="te-toca-h">
          <h2 id="te-toca-h" className="cor-label">
            Te toca · 0
          </h2>
          <p className="lt-now-calm">Nada te espera en este proyecto.</p>
          <span className="lt-cap lt-ptoca-foot">Light te avisa aquí cuando algo te espera.</span>
        </section>
      )}

      <section className="lt-glass flat lt-now-card lt-desk" aria-labelledby="now-run-h">
        <h2 id="now-run-h" className={`cor-label${working ? " acc" : ""}`}>
          Trabajando ahora · {paused ? 0 : running.length}
        </h2>
        <Working data={data} paused={paused} />
      </section>

      <section className="lt-glass flat lt-now-card lt-desk" id="prs" aria-labelledby="now-pr-h">
        <h2 id="now-pr-h" className="cor-label">
          PRs abiertos · {prs.length}
        </h2>
        {prs.length === 0 ? (
          <p className="lt-now-calm">Sin PRs abiertos.</p>
        ) : (
          <div className="lt-prs">
            {prs.map((i) => (
              <a key={i.key} href={i.pr!.url} target="_blank" rel="noreferrer noopener" className="lt-pr">
                <span className="cor-key">#{i.pr!.number}</span>
                <span className="lt-pr-title">{i.title}</span>
                <span className={`lt-pr-state${i.pr!.state === "open" ? " open" : ""}`}>{PR_STATE_LABELS[i.pr!.state]} ↗</span>
              </a>
            ))}
          </div>
        )}
      </section>

      {!paused && (rail.next_key || first) && (
        <section className="lt-next lt-desk" aria-labelledby="now-next-h">
          <h2 id="now-next-h" className="cor-label">
            Siguiente
          </h2>
          <p className="lt-cap">
            {first ? "Cuando respondas, el trabajo sigue solo." : null}
            {rail.next_key && (
              <>
                {first ? " " : ""}Sigue <span className="lt-mono">{rail.next_key}</span>.
              </>
            )}
          </p>
        </section>
      )}
    </aside>
  );
}

/** Who works on the project now, each with its clock; the paused wording while it is paused. */
function Working({ data, paused, compact = false }: { data: ProjectData; paused: boolean; compact?: boolean }) {
  if (paused) return <p className="lt-now-calm">En pausa: nada arranca aquí. Se reanuda en Plania.</p>;
  if (data.running.length === 0) return <p className="lt-now-calm">Ningún agente trabajando.</p>;
  return (
    <div className="lt-pruns">
      {data.running.map((r, n) => (
        <div key={n} className="lt-run">
          <span aria-hidden className="cor-agent" />
          <span className="lt-run-text">
            <b className="font-semibold">{r.agent}</b> <span className="cor-key">{r.task_key}</span>
            {!compact && (
              <span className="lt-run-meta">
                {r.role && r.role.toLowerCase() !== r.agent.toLowerCase() ? `${r.role} · ` : ""}desde las <LocalTime iso={r.since} />
              </span>
            )}
          </span>
          <Elapsed since={r.since} label={`Tiempo de ${r.agent} en ${r.task_key}`} className="lt-clock" />
        </div>
      ))}
    </div>
  );
}

/** The phone's map card: who works and the open PRs beside the small map. */
export function WorkNow({ data, paused }: { data: ProjectData; paused: boolean }) {
  const prs = openPrs(data.initiatives);
  return (
    <div className="lt-work">
      <h3 className={`cor-label${!paused && data.running.length ? " acc" : ""}`}>Trabajando · {paused ? 0 : data.running.length}</h3>
      <Working data={data} paused={paused} compact />
      {prs.map((i) => (
        <a key={i.key} href={i.pr!.url} target="_blank" rel="noreferrer noopener" className="lt-work-pr">
          <span className="cor-key">#{i.pr!.number}</span>
          <span className={`lt-pr-state${i.pr!.state === "open" ? " open" : ""}`}>PR {PR_STATE_LABELS[i.pr!.state]} ↗</span>
        </a>
      ))}
    </div>
  );
}

/** An initiative as a compact row: key, title, status, its four phases as a bar, then one line with the phase, what
 *  comes next and its PR. */
export function InitiativeRow({ slug, i, toca, data, paused }: { slug: string; i: Initiative; toca: TeTocaItem | undefined; data: ProjectData; paused: boolean }) {
  const phase = phaseOf(i);
  const hold = i.status.toLowerCase() === "on hold";
  const agent = paused ? undefined : runFor(data.running, i.key);
  const next = toca ? null : i.next_action;
  return (
    <article className={`lt-init${toca ? " you" : ""}`} id={i.key} aria-labelledby={`${i.key}-t`}>
      <div className="lt-init-head">
        <span className="cor-key">{i.key}</span>
        <h3 id={`${i.key}-t`}>
          <Link href={taskHref(slug, i.key)}>{i.title}</Link>
        </h3>
        <span className="lt-init-state">
          <span className="lt-wide">{statusWord(i.status)}</span>
          <span className="lt-narrow">
            {PHASES[phase]}
            {toca ? " · te espera" : hold ? " · en espera" : ""}
          </span>
        </span>
      </div>
      <div className="lt-ph" role="img" aria-label={`Fase ${phase + 1} de ${PHASES.length}: ${PHASES[phase]}${toca ? ", te espera" : hold ? ", en espera" : ""}`}>
        {PHASES.map((name, n) => (
          <i key={name} className={n < phase ? "on" : n === phase ? (toca ? "you" : hold ? "bad" : "on") : undefined} />
        ))}
      </div>
      <p className="lt-cap lt-init-line">
        {PHASES[phase]} · {hold ? "en espera" : "ahora"}
        {toca && <span className="lt-init-you"> · {TE_TOCA_VERBS[toca.kind]}, te espera a ti</span>}
        {next && ` · ${next}`}
        {agent && ` · ${agent.agent}`}
        {i.pr && (
          <>
            {" · "}
            <a href={i.pr.url} target="_blank" rel="noreferrer noopener" className="lt-init-pr">
              PR #{i.pr.number} {PR_STATE_LABELS[i.pr.state]}
            </a>
          </>
        )}
        {!toca && !next && !agent && !i.pr && (
          <>
            {" · actualizada "}
            <RelativeTime iso={i.updated_at} />
          </>
        )}
      </p>
    </article>
  );
}

/** The project's ideas, one column of small chips per stage; the ones left from Light are marked. */
export function IdeaPipeline({ slug, ideas, nextKey }: { slug: string; ideas: ProjectData["ideas"]; nextKey: string | null }) {
  const mine = ideas.filter((i) => i.from_light).length;
  return (
    <section className="lt-glass lt-pipe" id="ideas" aria-labelledby="ideas-h">
      <div className="lt-pipe-top">
        <h2 id="ideas-h" className="cor-label">
          Ideas por etapa · {ideas.length}
        </h2>
        {mine > 0 && <span className="lt-cap lt-pipe-mine">{mine} desde Light</span>}
      </div>
      {ideas.length === 0 ? (
        <p className="lt-now-calm">Sin ideas abiertas. Deja una abajo.</p>
      ) : (
        <div className="lt-pipe-scroll" tabIndex={0} role="group" aria-label="Ideas por etapa">
          <div className="lt-pipe-cols">
            {IDEA_STAGES.map((stage) => {
              const here = ideas.filter((i) => i.stage === stage);
              return (
                <div key={stage} className="lt-pipe-col">
                  <span className="lt-cap">
                    {IDEA_STAGE_LABELS[stage]} · {here.length}
                  </span>
                  {here.map((i) => (
                    <Link key={i.key} href={taskHref(slug, i.key)} className={`lt-pipe-chip${i.from_light ? " mine" : ""}`}>
                      <span>{i.title}</span>
                      <span className="lt-pipe-key">
                        {i.key}
                        {i.from_light && " · Light"}
                        {i.key === nextKey && " · sigue"}
                      </span>
                    </Link>
                  ))}
                </div>
              );
            })}
          </div>
        </div>
      )}
    </section>
  );
}
