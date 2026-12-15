import type { ProjectData } from "@/contract/light-contract";
import type { IdeaRow } from "@/server/ideas";

// What the ideas list (a client component) is given: plain values only, and no more of a project than it reads.

/** Enough of a project to say where an accepted idea now sits. */
export type IdeaProject = { slug: string; title: string; ideas: { key: string; stage: ProjectData["ideas"][number]["stage"] }[]; initiatives: string[] };
/** An idea as the browser gets it (dates as ISO text). */
export type IdeaView = Pick<IdeaRow, "id" | "projectSlug" | "text" | "source" | "status" | "planiaKey"> & { createdAt: string };

export function ideaViews(rows: IdeaRow[]): IdeaView[] {
  return rows.map((r) => ({
    id: r.id,
    projectSlug: r.projectSlug,
    text: r.text,
    source: r.source,
    status: r.status,
    planiaKey: r.planiaKey,
    createdAt: r.createdAt.toISOString(),
  }));
}

export function ideaProjects(projects: { slug: string; title: string; data: ProjectData }[]): IdeaProject[] {
  return projects.map((p) => ({
    slug: p.slug,
    title: p.title,
    ideas: p.data.ideas.map((i) => ({ key: i.key, stage: i.stage })),
    initiatives: p.data.initiatives.map((i) => i.key),
  }));
}
