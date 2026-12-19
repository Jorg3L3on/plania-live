"use client";

import Link from "next/link";
import { useId, useState, useTransition } from "react";
import { deleteIdeaAction, leaveIdeaAction } from "@/app/actions/ideas";
import { formatWhen, relativeTime } from "@/lib/freshness";
import { IDEA_STAGE_LABELS } from "@/lib/rail";
import { canDelete } from "@/server/ideas";
import { useNow } from "./clock";
import type { IdeaProject, IdeaView } from "./idea-views";
import { IDEA_LEFT_EVENT } from "./pulse-store";

type Filter = "all" | "waiting" | "in" | "out";
/** Pending until Plania picks it up; picked up once it has (delivered, then accepted with a key); or discarded there. */
const groupOf = (i: IdeaView): Exclude<Filter, "all"> => (i.status === "pending" ? "waiting" : i.status === "discarded" ? "out" : "in");
const FILTERS: [Filter, string][] = [
  ["all", "Todas"],
  ["waiting", "Pendientes"],
  ["in", "Recogidas"],
  ["out", "Descartadas"],
];
const DAY_MS = 86_400_000;

/** Where an accepted idea now sits in Plania, when the last snapshot lists its key. */
function stageOf(idea: IdeaView, projects: IdeaProject[]): string | null {
  if (idea.status !== "accepted" || !idea.planiaKey) return null;
  const project = projects.find((p) => p.slug === idea.projectSlug);
  const found = project?.ideas.find((i) => i.key === idea.planiaKey);
  if (found) return IDEA_STAGE_LABELS[found.stage];
  return project?.initiatives.includes(idea.planiaKey) ? "Iniciativa" : null;
}

/** «hace 6 min» within a day, «12 dic, 14:05» after; the exact time on hover. */
function When({ iso }: { iso: string }) {
  const now = useNow(60_000);
  const d = new Date(iso);
  if (now === null) return <time dateTime={iso}> </time>;
  return (
    <time dateTime={iso} title={formatWhen(d, now)}>
      {now - d.getTime() < DAY_MS ? relativeTime(d, now) : formatWhen(d, now)}
    </time>
  );
}

/**
 * «Mis ideas»: what was left from Light and what Plania did with it, one row each: the idea, its project and when on
 * the left, its state on the right (pending until Plania picks it up, then its key and stage). An idea Plania has not
 * picked up can be taken back; «Deshacer» then leaves it again as a new idea (it counts against the day).
 */
export function MyIdeas({
  ideas,
  projects,
  showProject = true,
  filters = false,
  heading,
}: {
  ideas: IdeaView[];
  projects: IdeaProject[];
  showProject?: boolean;
  filters?: boolean;
  /** Draws the «Mis ideas · n» label row (an h2), with the filters beside it. Leave out when the page draws it. */
  heading?: string;
}) {
  const [filter, setFilter] = useState<Filter>("all");
  const [gone, setGone] = useState<IdeaView | null>(null);
  const [failed, setFailed] = useState<string | null>(null);
  const [pending, start] = useTransition();
  const headingId = useId();

  const titles = new Map(projects.map((p) => [p.slug, p.title]));
  const counts: Record<Filter, number> = { all: ideas.length, waiting: 0, in: 0, out: 0 };
  for (const i of ideas) counts[groupOf(i)] += 1;
  const shown = filter === "all" ? ideas : ideas.filter((i) => groupOf(i) === filter);

  function remove(idea: IdeaView) {
    const form = new FormData();
    form.set("id", idea.id);
    setFailed(null);
    start(async () => {
      const result = await deleteIdeaAction({ status: "idle" }, form);
      if (result.status === "ok") setGone(idea);
      else if (result.status === "error") setFailed(result.message);
    });
  }
  function restore(idea: IdeaView) {
    const form = new FormData();
    form.set("project", idea.projectSlug);
    form.set("text", idea.text);
    start(async () => {
      const result = await leaveIdeaAction({ status: "idle" }, form);
      if (result.status === "error") return setFailed(result.message);
      setGone(null);
      window.dispatchEvent(new Event(IDEA_LEFT_EVENT));
    });
  }

  const filterBar = filters && ideas.length > 0 && (
    <div className="lt-mini-tabs" role="group" aria-label="Filtrar ideas">
      {FILTERS.filter(([f]) => f !== "out" || counts.out > 0).map(([f, label]) => (
        <button key={f} type="button" className="cor-tab" aria-pressed={filter === f} onClick={() => setFilter(f)}>
          {label}
          <span className="lt-sr"> ({counts[f]})</span>
        </button>
      ))}
    </div>
  );

  return (
    <div className="lt-mine-body">
      {heading !== undefined ? (
        <div className="lt-mine-head">
          <h2 id={headingId} className="cor-label">
            {heading} · {ideas.length}
          </h2>
          {filterBar}
        </div>
      ) : (
        filterBar && <div className="lt-mine-head">{filterBar}</div>
      )}
      {gone && (
        <div role="status" className="lt-undo">
          <span>Idea borrada. Plania nunca llegó a verla.</span>
          <button type="button" className="cor-btn secondary small" disabled={pending} onClick={() => restore(gone)}>
            Deshacer
          </button>
        </div>
      )}
      {failed && (
        <p role="alert" className="lt-cap lt-bad">
          {failed}
        </p>
      )}
      {ideas.length === 0 && !gone && <p className="lt-cap lt-mine-empty">Aún no has dejado ideas. Lo que dejes aparece aquí hasta que Plania lo recoja.</p>}
      {ideas.length > 0 && shown.length === 0 && <p className="lt-cap lt-mine-empty">Nada en este estado.</p>}
      {shown.length > 0 && (
        <ul className="lt-ideas-list" aria-labelledby={heading !== undefined ? headingId : undefined}>
          {shown.map((idea) => {
            const where = [showProject ? (titles.get(idea.projectSlug) ?? idea.projectSlug) : null, idea.source === "mcp" ? "desde Claude" : null];
            const stage = stageOf(idea, projects);
            return (
              <li key={idea.id} className={idea.status === "discarded" ? "lt-idea out" : "lt-idea"}>
                <span className="lt-idea-text">
                  <b>{idea.text}</b>
                  <span className="lt-cap">
                    {where.filter(Boolean).map((w) => `${w} · `)}
                    <When iso={idea.createdAt} />
                  </span>
                </span>
                <span className="lt-idea-end">
                  {idea.status === "pending" && (
                    <>
                      <span className="lt-idea-state">
                        Pendiente<span className="lt-desk"> · Plania aún no la recogió</span>
                      </span>
                      {canDelete(idea) && (
                        <button type="button" className="cor-btn quiet small lt-idea-act" disabled={pending} onClick={() => remove(idea)}>
                          Borrar
                        </button>
                      )}
                    </>
                  )}
                  {idea.status === "delivered" && (
                    <span className="lt-idea-state">
                      Recogida<span className="lt-desk"> · la decides en Plania</span>
                    </span>
                  )}
                  {idea.status === "accepted" &&
                    (idea.planiaKey ? (
                      <Link href={`/p/${idea.projectSlug}#ideas`} className="lt-idea-state good lt-idea-act">
                        {idea.planiaKey}
                        {stage && ` · ${stage}`}
                      </Link>
                    ) : (
                      <span className="lt-idea-state good">En Plania</span>
                    ))}
                  {idea.status === "discarded" && <span className="lt-idea-state quiet">Descartada</span>}
                </span>
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}
