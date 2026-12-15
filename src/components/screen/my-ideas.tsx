import type { ProjectRow } from "@/server/screen-data";
import { IDEA_STAGE_LABELS } from "@/lib/rail";
import { cn } from "@/lib/utils";
import { canDelete, ideaStateLabel, type IdeaRow } from "@/server/ideas";
import { DeleteIdeaButton } from "./delete-idea-button";
import { LocalTime } from "./local-time";

/** Where an accepted idea now sits in Plania, when the last snapshot lists its key. */
function stageOf(idea: IdeaRow, projects: ProjectRow[]): string | null {
  if (idea.status !== "accepted" || !idea.planiaKey) return null;
  const project = projects.find((p) => p.slug === idea.projectSlug);
  const found = project?.data.ideas.find((i) => i.key === idea.planiaKey);
  if (found) return IDEA_STAGE_LABELS[found.stage];
  return project?.data.initiatives.some((i) => i.key === idea.planiaKey) ? "iniciativa" : null;
}

/** «Mis ideas»: what was left from Light and what Plania did with it. */
export function MyIdeas({
  ideas,
  projects,
  showProject = true,
}: {
  ideas: IdeaRow[];
  projects: ProjectRow[];
  showProject?: boolean;
}) {
  if (ideas.length === 0) return <p className="cor-text py-3">Aún no has dejado ideas.</p>;
  const titles = new Map(projects.map((p) => [p.slug, p.title]));
  return (
    <ul className="cor-list">
      {ideas.map((idea) => {
        const stage = stageOf(idea, projects);
        const waiting = idea.status === "pending" || idea.status === "delivered";
        return (
          <li key={idea.id} className="flex items-start gap-3 py-3">
            <div className="flex min-w-0 flex-1 flex-col gap-0.5">
              <p className={cn("text-sm break-words whitespace-pre-line", idea.status === "discarded" && "cor-muted line-through")}>
                {idea.text}
              </p>
              <p className="cor-cap flex flex-wrap items-baseline gap-x-2">
                {showProject && <span>{titles.get(idea.projectSlug) ?? idea.projectSlug}</span>}
                <span>
                  <LocalTime iso={idea.createdAt.toISOString()} withDate />
                </span>
                {idea.source === "mcp" && <span>desde Claude</span>}
              </p>
            </div>
            <span className={cn("cor-state mt-0.5 shrink-0", waiting && "amber", idea.status === "accepted" && "live")}>
              {idea.status === "accepted" && idea.planiaKey ? (
                <>
                  en Plania · <span className="cor-key">{idea.planiaKey}</span>
                  {stage && <> · {stage}</>}
                </>
              ) : (
                ideaStateLabel(idea)
              )}
            </span>
            {canDelete(idea) && <DeleteIdeaButton id={idea.id} />}
          </li>
        );
      })}
    </ul>
  );
}
