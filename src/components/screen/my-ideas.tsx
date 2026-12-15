"use client";

import Link from "next/link";
import { useState, useTransition } from "react";
import { deleteIdeaAction, leaveIdeaAction } from "@/app/actions/ideas";
import { IDEA_STAGE_LABELS } from "@/lib/rail";
import { canDelete } from "@/server/ideas";
import type { IdeaProject, IdeaView } from "./idea-views";
import { LocalTime } from "./local-time";
import { IDEA_LEFT_EVENT } from "./pulse-store";

type Filter = "all" | "waiting" | "in" | "out";
const groupOf = (i: IdeaView): Exclude<Filter, "all"> => (i.status === "accepted" ? "in" : i.status === "discarded" ? "out" : "waiting");
const FILTERS: [Filter, string][] = [
  ["all", "Todas"],
  ["waiting", "Esperando"],
  ["in", "En Plania"],
  ["out", "Descartadas"],
];

/** Where an accepted idea now sits in Plania, when the last snapshot lists its key. */
function stageOf(idea: IdeaView, projects: IdeaProject[]): string | null {
  if (idea.status !== "accepted" || !idea.planiaKey) return null;
  const project = projects.find((p) => p.slug === idea.projectSlug);
  const found = project?.ideas.find((i) => i.key === idea.planiaKey);
  if (found) return `etapa ${IDEA_STAGE_LABELS[found.stage]}`;
  return project?.initiatives.includes(idea.planiaKey) ? "iniciativa" : null;
}

/** The four steps every idea takes: left here, picked up by Plania, your decision there, in Plania with a key. */
function Journey({ idea, stage }: { idea: IdeaView; stage: string | null }) {
  const at = idea.status === "pending" ? 1 : idea.status === "delivered" ? 2 : 4;
  const steps = [
    <>
      Dejada · <LocalTime iso={idea.createdAt} withDate />
    </>,
    at > 1 ? "Recogida" : "Esperando a Plania…",
    at > 2 ? "Aceptada" : "Tu toque en Plania",
    at > 3 ? (stage ? `En Plania · ${stage}` : "En Plania") : "Con clave",
  ];
  return (
    <ol className="lt-journey" aria-label={`Paso ${Math.min(at + 1, 4)} de 4`}>
      {steps.map((label, n) => (
        <li key={n} className={`lt-phase${n < at ? " done" : n === at ? " now" : ""}`}>
          <i aria-hidden />
          <span>{label}</span>
        </li>
      ))}
    </ol>
  );
}

/**
 * «Mis ideas»: what was left from Light and what Plania did with it, as cards with their journey. An idea Plania has
 * not picked up can be taken back; «Deshacer» then leaves it again as a new idea (it counts against the day).
 */
export function MyIdeas({
  ideas,
  projects,
  showProject = true,
  filters = false,
}: {
  ideas: IdeaView[];
  projects: IdeaProject[];
  showProject?: boolean;
  filters?: boolean;
}) {
  const [filter, setFilter] = useState<Filter>("all");
  const [gone, setGone] = useState<IdeaView | null>(null);
  const [failed, setFailed] = useState<string | null>(null);
  const [pending, start] = useTransition();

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

  return (
    <div className="flex flex-col gap-2.5">
      {filters && ideas.length > 0 && (
        <div className="lt-filters" role="group" aria-label="Filtrar ideas">
          {FILTERS.filter(([f]) => f === "all" || counts[f] > 0).map(([f, label]) => (
            <button key={f} type="button" className="lt-filter" aria-pressed={filter === f} onClick={() => setFilter(f)}>
              {label}
              <span>{counts[f]}</span>
            </button>
          ))}
        </div>
      )}
      {gone && (
        <div role="status" className="lt-undo">
          <span>Idea borrada. Plania nunca llegó a verla.</span>
          <button type="button" className="cor-btn secondary small" style={{ minHeight: 36 }} disabled={pending} onClick={() => restore(gone)}>
            Deshacer
          </button>
        </div>
      )}
      {failed && (
        <p role="alert" className="cor-text lt-bad">
          {failed}
        </p>
      )}
      {ideas.length === 0 && !gone && <p className="cor-text py-1">Aún no has dejado ideas. Lo que dejes aparece aquí hasta que Plania lo recoja.</p>}
      {ideas.length > 0 && shown.length === 0 && <p className="cor-text py-1">Nada en este estado.</p>}
      {shown.map((idea) => {
        const where = [
          showProject ? (titles.get(idea.projectSlug) ?? idea.projectSlug) : null,
          idea.source === "mcp" ? "desde Claude" : "desde la pantalla",
        ].filter(Boolean);
        if (idea.status === "discarded") {
          return (
            <article key={idea.id} className="lt-idea out">
              <div className="lt-idea-top">
                <p className="cor-muted line-through">{idea.text}</p>
              </div>
              <p className="cor-cap">
                {where.join(" · ")} · <LocalTime iso={idea.createdAt} withDate /> · descartada en Plania
              </p>
            </article>
          );
        }
        return (
          <article key={idea.id} className="lt-idea">
            <div className="lt-idea-top">
              <p>{idea.text}</p>
              {canDelete(idea) ? (
                <button type="button" className="cor-btn quiet small" style={{ minHeight: 36 }} disabled={pending} onClick={() => remove(idea)}>
                  Borrar
                </button>
              ) : (
                idea.status === "accepted" &&
                idea.planiaKey && (
                  <Link href={`/p/${idea.projectSlug}#ideas`} className="cor-key inline-flex min-h-9 shrink-0 items-center hover:underline">
                    {idea.planiaKey} →
                  </Link>
                )
              )}
            </div>
            <Journey idea={idea} stage={stageOf(idea, projects)} />
            <p className="cor-cap">
              {where.join(" · ")}
              {canDelete(idea) && " · aún puedes borrarla: Plania no la ha recogido"}
            </p>
          </article>
        );
      })}
    </div>
  );
}

