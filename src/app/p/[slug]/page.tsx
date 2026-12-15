import Link from "next/link";
import { notFound } from "next/navigation";
import { Suspense, type ReactNode } from "react";
import { NoAccess } from "@/components/auth/no-access";
import { AutoRefresh } from "@/components/screen/auto-refresh";
import { ActivityFeed } from "@/components/screen/activity-feed";
import { IdeaBar } from "@/components/screen/idea-bar";
import { LocalTime } from "@/components/screen/local-time";
import { MyIdeas } from "@/components/screen/my-ideas";
import { UpdateNotice } from "@/components/screen/notices";
import { Shell } from "@/components/screen/shell";
import { SyncStatus } from "@/components/screen/sync-status";
import { TeToca } from "@/components/screen/te-toca";
import { IDEA_STAGES, type ProjectData } from "@/contract/light-contract";
import { IDEA_STAGE_LABELS } from "@/lib/rail";
import { cn } from "@/lib/utils";
import { getIdeas, getProjectPage, getRecentActivity } from "@/server/screen-data";
import { requireViewer } from "@/server/viewer";

type Initiative = ProjectData["initiatives"][number];

const PR_STATE_LABELS: Record<NonNullable<Initiative["pr"]>["state"], string> = {
  open: "abierto",
  draft: "borrador",
  merged: "fusionado",
  closed: "cerrado",
};

const PROJECT_FEED_LIMIT = 30;

export default function ProjectPage({ params }: PageProps<"/p/[slug]">) {
  return (
    <Suspense fallback={<div className="mx-auto h-40 w-full max-w-6xl animate-pulse px-6 pt-20" />}>
      <ProjectContent params={params} />
    </Suspense>
  );
}

async function ProjectContent({ params }: Pick<PageProps<"/p/[slug]">, "params">) {
  const viewer = await requireViewer();
  if (viewer.access !== "owner") return <NoAccess name={viewer.name} />;

  const { slug } = await params;
  if (!/^[a-z0-9][a-z0-9-]{0,62}$/.test(slug)) notFound();
  const [{ state, project }, lightIdeas, { rows: feed }] = await Promise.all([
    getProjectPage(slug),
    getIdeas(slug),
    getRecentActivity({ project: slug, limit: PROJECT_FEED_LIMIT }),
  ]);
  if (!project) notFound();

  const { data } = project;
  const paused = project.paused || data.rail.paused;
  // Ideas left from Light that Plania accepted, by the key they got there.
  const fromLightByKey = new Map(lightIdeas.filter((i) => i.planiaKey).map((i) => [i.planiaKey!, i.text]));
  const openPrs = data.initiatives.filter((i) => i.pr && (i.pr.state === "open" || i.pr.state === "draft"));

  return (
    <Shell>
      <AutoRefresh />
      <main className="flex flex-col gap-8">
        <UpdateNotice state={state} />
        <section className="flex flex-col gap-2 pt-2">
          <Link href="/" className="text-sm text-muted-foreground hover:text-foreground">
            ← Proyectos
          </Link>
          <div className="flex flex-wrap items-center gap-3">
            <h1 className="text-2xl font-semibold sm:text-3xl">{project.title}</h1>
            {paused ? (
              <span className="rounded-full px-3 py-1 text-xs font-medium text-muted-foreground ring-1 ring-border">
                En pausa
              </span>
            ) : (
              <TeToca teToca={data.te_toca} projectTitle={project.title} />
            )}
          </div>
          {project.headline && <p className="text-lg text-foreground/85">{project.headline}</p>}
          {data.rail.next_key && (
            <p className="text-sm text-muted-foreground">
              sigue <span className="font-mono text-foreground/80">{data.rail.next_key}</span>
            </p>
          )}
          <SyncStatus lastSyncAt={state?.lastSyncAt?.toISOString() ?? null} />
        </section>

        {data.te_toca.count > 0 && (
          <Section title={`Te toca · ${data.te_toca.count}`} accent="te-toca">
            <ul className="space-y-1.5">
              {data.te_toca.items.map((item, i) => (
                <li key={i} className="text-sm">
                  {item.title}
                </li>
              ))}
            </ul>
            <p className="mt-3 text-sm font-medium text-te-toca">Respóndela en Plania</p>
          </Section>
        )}

        <div className="grid gap-8 md:grid-cols-2">
          <Section title="Trabajando ahora" accent="in-progress">
            {data.running.length === 0 ? (
              <Empty>Ningún agente trabajando.</Empty>
            ) : (
              <ul className="space-y-2">
                {data.running.map((r, i) => (
                  <li key={i} className="flex items-baseline justify-between gap-3 text-sm">
                    <span className="min-w-0">
                      <span className="font-medium text-in-progress">{r.agent}</span>
                      {r.role && <span className="text-muted-foreground"> · {r.role}</span>}
                      <span className="ml-2 font-mono text-foreground/80">{r.task_key}</span>
                    </span>
                    <span className="shrink-0 text-xs text-muted-foreground">
                      desde las <LocalTime iso={r.since} />
                    </span>
                  </li>
                ))}
              </ul>
            )}
          </Section>

          <Section title="PRs abiertos">
            {openPrs.length === 0 ? (
              <Empty>Sin PRs abiertos.</Empty>
            ) : (
              <ul className="space-y-2">
                {openPrs.map((i) => (
                  <li key={i.key} className="flex items-baseline gap-2 text-sm">
                    <a href={i.pr!.url} target="_blank" rel="noreferrer noopener" className="font-mono hover:underline">
                      #{i.pr!.number}
                    </a>
                    <span className="min-w-0 truncate">{i.title}</span>
                    <span className="ml-auto shrink-0 text-xs text-muted-foreground">{PR_STATE_LABELS[i.pr!.state]}</span>
                  </li>
                ))}
              </ul>
            )}
          </Section>
        </div>

        <Section title="Iniciativas abiertas">
          {data.initiatives.length === 0 ? (
            <Empty>Sin iniciativas abiertas.</Empty>
          ) : (
            <ul className="divide-y">
              {data.initiatives.map((i) => (
                <li key={i.key} className="grid gap-1 py-3 sm:grid-cols-[6rem_1fr_auto] sm:gap-4">
                  <span className="font-mono text-sm text-foreground/80">{i.key}</span>
                  <div className="min-w-0">
                    <p className="text-sm font-medium">{i.title}</p>
                    {i.next_action && <p className="text-sm text-muted-foreground">Siguiente: {i.next_action}</p>}
                  </div>
                  <div className="flex items-baseline gap-3 text-xs text-muted-foreground sm:justify-end">
                    <span className="rounded-full px-2 py-0.5 ring-1 ring-border">{i.status}</span>
                    {i.pr && (
                      <a href={i.pr.url} target="_blank" rel="noreferrer noopener" className="hover:underline">
                        PR #{i.pr.number} · {PR_STATE_LABELS[i.pr.state]}
                      </a>
                    )}
                  </div>
                </li>
              ))}
            </ul>
          )}
        </Section>

        <Section title="Actividad">
          <ActivityFeed rows={feed} />
        </Section>

        <Section title="Mis ideas">
          <IdeaBar projects={[{ slug: project.slug, title: project.title }]} defaultProject={project.slug} />
          <MyIdeas ideas={lightIdeas} projects={[project]} showProject={false} />
        </Section>

        <Section title="Ideas por etapa">
          {data.ideas.length === 0 ? (
            <Empty>Sin ideas.</Empty>
          ) : (
            <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-5">
              {IDEA_STAGES.map((stage) => {
                const ideas = data.ideas.filter((i) => i.stage === stage);
                return (
                  <div key={stage} className="flex flex-col gap-2">
                    <h3 className="text-xs font-medium tracking-wide text-muted-foreground uppercase">
                      {IDEA_STAGE_LABELS[stage]} <span className="tabular-nums">· {ideas.length}</span>
                    </h3>
                    <ul className="space-y-1.5">
                      {ideas.map((idea) => (
                        <li
                          key={idea.key}
                          className="rounded-lg border bg-card px-3 py-2 text-sm"
                          title={fromLightByKey.get(idea.key) ? `Dejada en Light: ${fromLightByKey.get(idea.key)}` : undefined}
                        >
                          <span className="mr-2 font-mono text-xs text-muted-foreground">{idea.key}</span>
                          {idea.title}
                          {(idea.from_light || fromLightByKey.has(idea.key)) && (
                            <span className="ml-2 text-xs text-muted-foreground">· desde Light</span>
                          )}
                        </li>
                      ))}
                    </ul>
                  </div>
                );
              })}
            </div>
          )}
        </Section>
      </main>
    </Shell>
  );
}

function Section({ title, accent, children }: { title: string; accent?: "te-toca" | "in-progress"; children: ReactNode }) {
  return (
    <section className="flex flex-col gap-3">
      <h2
        className={cn(
          "text-sm font-semibold",
          accent === "te-toca" && "text-te-toca",
          accent === "in-progress" && "text-in-progress",
        )}
      >
        {title}
      </h2>
      {children}
    </section>
  );
}

function Empty({ children }: { children: ReactNode }) {
  return <p className="text-sm text-muted-foreground">{children}</p>;
}
