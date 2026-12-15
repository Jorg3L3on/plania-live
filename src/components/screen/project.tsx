import type { ReactNode } from "react";
import type { ProjectData } from "@/contract/light-contract";
import { IDEA_STAGES } from "@/lib/stages";
import { PHASES, phaseOf, statusWord } from "@/lib/orbitas";
import { IDEA_STAGE_LABELS, RAIL_LABELS } from "@/lib/rail";
import { Elapsed, LocalTime, RelativeTime } from "./local-time";
import { TE_TOCA_VERBS } from "@/lib/rail";

type Initiative = ProjectData["initiatives"][number];
type TeTocaItem = ProjectData["te_toca"]["items"][number];

export const PR_STATE_LABELS: Record<NonNullable<Initiative["pr"]>["state"], string> = {
  open: "abierto",
  draft: "borrador",
  merged: "fusionado",
  closed: "cerrado",
};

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

/** «Ahora», docked beside the map: what waits on the owner here, who works, the open PRs, what comes next. */
export function NowPanel({ data, paused }: { data: ProjectData; paused: boolean }) {
  const { te_toca, running, initiatives, rail } = data;
  const prs = initiatives.filter((i) => i.pr && (i.pr.state === "open" || i.pr.state === "draft"));
  const first = te_toca.items[0];
  return (
    <aside className="lt-now" aria-label="Ahora">
      {te_toca.count > 0 ? (
        <section className="lt-card you" id="te-toca" aria-label="Te toca">
          <h2 className="cor-label amber">Te toca · {te_toca.count}</h2>
          {te_toca.items.map((t, n) => (
            <div key={n} className={n > 0 ? "border-t border-[rgba(255,180,84,.14)] pt-2.5" : undefined}>
              <p className={n === 0 ? "lt-you-title" : "font-medium"}>{t.title}</p>
              <p className="cor-cap mt-1">
                {TE_TOCA_VERBS[t.kind]} · etapa {RAIL_LABELS[t.column]}
              </p>
            </div>
          ))}
          {te_toca.count > te_toca.items.length && <p className="cor-cap">y {te_toca.count - te_toca.items.length} más en Plania</p>}
          <p className="lt-you-foot">
            <span>{first ? "Se responde en Plania. Light te avisa aquí cuando algo te espera." : "Se responde en Plania."}</span>
          </p>
        </section>
      ) : (
        <section className="lt-card" aria-label="Te toca">
          <h2 className="cor-label">Te toca · 0</h2>
          <p className="cor-text">Nada te espera en este proyecto.</p>
        </section>
      )}

      <section className={`lt-card${running.length && !paused ? " live" : ""}`} aria-label="Trabajando ahora">
        <h2 className={`cor-label${running.length && !paused ? " violet" : ""}`}>Trabajando ahora · {paused ? 0 : running.length}</h2>
        {paused ? (
          <p className="cor-text">En pausa: nada arranca aquí. Se reanuda en Plania.</p>
        ) : running.length === 0 ? (
          <p className="cor-text">Ningún agente trabajando.</p>
        ) : (
          running.map((r, n) => (
            <div key={n} className="lt-run">
              <span aria-hidden className="cor-agent" />
              <span className="lt-run-text">
                <b className="font-medium">{r.agent}</b> <span className="cor-key">{r.task_key}</span>
                <span className="cor-cap block">
                  {r.role && r.role.toLowerCase() !== r.agent.toLowerCase() ? `${r.role} · ` : ""}desde las <LocalTime iso={r.since} />
                </span>
              </span>
              <Elapsed since={r.since} label={`Tiempo de ${r.agent} en ${r.task_key}`} className="lt-clock" />
            </div>
          ))
        )}
      </section>

      <section className="lt-card" aria-label="PRs abiertos">
        <h2 className="cor-label">PRs abiertos · {prs.length}</h2>
        {prs.length === 0 ? (
          <p className="cor-text">Sin PRs abiertos.</p>
        ) : (
          <div>
            {prs.map((i) => (
              <a key={i.key} href={i.pr!.url} target="_blank" rel="noreferrer noopener" className="lt-pr">
                <span className="cor-key">#{i.pr!.number}</span>
                <span className="cor-ellipsis">{i.title}</span>
                <span className="cor-state ok">{PR_STATE_LABELS[i.pr!.state]} ↗</span>
              </a>
            ))}
          </div>
        )}
      </section>

      {!paused && (rail.next_key || first) && (
        <section className="lt-card" aria-label="Siguiente">
          <h2 className="cor-label">Siguiente</h2>
          <p className="cor-text">
            {first ? "Cuando respondas, el trabajo sigue solo." : null}
            {rail.next_key && (
              <>
                {first ? " " : ""}Sigue <span className="cor-key">{rail.next_key}</span>.
              </>
            )}
          </p>
        </section>
      )}
    </aside>
  );
}

/** An initiative as a card: its four phases as a bar, what comes next and its PR. */
export function InitiativeCard({ i, toca }: { i: Initiative; toca: TeTocaItem | undefined }) {
  const phase = phaseOf(i);
  const hold = i.status.toLowerCase() === "on hold";
  return (
    <article className={`lt-init${toca ? " you" : ""}`} id={i.key}>
      <div className="lt-init-head">
        <span className="cor-key">{i.key}</span>
        <h3>{i.title}</h3>
        <span className={`cor-state${hold ? "" : " live"}`}>{statusWord(i.status)}</span>
        <span className="cor-cap">
          {i.pr && (
            <>
              <a href={i.pr.url} target="_blank" rel="noreferrer noopener" className="hover:underline">
                PR #{i.pr.number} {PR_STATE_LABELS[i.pr.state]}
              </a>
              {" · "}
            </>
          )}
          actualizada <RelativeTime iso={i.updated_at} />
        </span>
      </div>
      <ol className="lt-phases" aria-label={`Fase ${phase + 1} de ${PHASES.length}: ${PHASES[phase]}`}>
        {PHASES.map((name, n) => (
          <li key={name} className={`lt-phase${n < phase ? " done" : n === phase ? ` now${toca ? " you" : ""}${hold ? " hold" : ""}` : ""}`}>
            <i aria-hidden />
            <span>
              {name}
              {n < phase ? " ✓" : n === phase ? (hold ? " · en espera" : " · ahora") : ""}
            </span>
          </li>
        ))}
      </ol>
      {(i.next_action || toca) && (
        <p className="cor-text">
          <span className="cor-label mr-2">Siguiente</span>
          {i.next_action ?? TE_TOCA_VERBS[toca!.kind]}
          {toca && <span className="cor-amber"> · te espera a ti</span>}
        </p>
      )}
    </article>
  );
}

/** The project's ideas, one column per stage; the ones left from Light are marked. */
export function IdeaPipeline({ ideas }: { ideas: ProjectData["ideas"] }) {
  return (
    <div className="lt-pipe" tabIndex={0} role="group" aria-label="Ideas por etapa">
      <div>
        {IDEA_STAGES.map((stage) => {
          const here = ideas.filter((i) => i.stage === stage);
          return (
            <div key={stage} className="lt-pipe-col">
              <span className="cor-label">
                {IDEA_STAGE_LABELS[stage]}
                {here.length > 0 && ` · ${here.length}`}
              </span>
              {here.map((i) => (
                <div key={i.key} className={`lt-pipe-card${i.from_light ? " mine" : ""}`}>
                  <span>{i.title}</span>
                  <span>
                    <span className="cor-key">{i.key}</span>
                    {i.from_light && <span className="cor-cap"> · desde Light</span>}
                  </span>
                </div>
              ))}
            </div>
          );
        })}
      </div>
    </div>
  );
}
