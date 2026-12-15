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
  if (ideas.length === 0) return <p className="text-sm text-muted-foreground">Aún no has dejado ideas.</p>;
  const titles = new Map(projects.map((p) => [p.slug, p.title]));
  return (
    <ul className="divide-y">
      {ideas.map((idea) => {
        const stage = stageOf(idea, projects);
        const waiting = idea.status === "pending" || idea.status === "delivered";
        return (
          <li key={idea.id} className="flex items-start gap-3 py-2.5">
            <div className="flex min-w-0 flex-1 flex-col gap-0.5">
              <p className={cn("text-sm break-words whitespace-pre-line", idea.status === "discarded" && "text-muted-foreground line-through")}>
                {idea.text}
              </p>
              <p className="flex flex-wrap items-baseline gap-x-2 text-xs text-muted-foreground">
                {showProject && <span>{titles.get(idea.projectSlug) ?? idea.projectSlug}</span>}
                <span>
                  <LocalTime iso={idea.createdAt.toISOString()} withDate />
                </span>
                {idea.source === "mcp" && <span>desde Claude</span>}
              </p>
            </div>
            <span
              className={cn(
                "shrink-0 rounded-full px-2.5 py-0.5 text-xs ring-1",
                waiting && "text-te-toca ring-te-toca/40",
                idea.status === "accepted" && "text-foreground ring-border",
                idea.status === "discarded" && "text-muted-foreground ring-border",
              )}
            >
              {idea.status === "accepted" && idea.planiaKey ? (
                <>
                  en Plania como <span className="font-mono">{idea.planiaKey}</span>
                  {stage && <span className="text-muted-foreground"> · {stage}</span>}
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
