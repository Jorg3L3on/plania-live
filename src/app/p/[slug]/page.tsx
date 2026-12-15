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
import { Logo } from "@/components/screen/logo";
import { TE_TOCA_VERBS } from "@/components/screen/stream";
import { IDEA_STAGES, type ProjectData } from "@/contract/light-contract";
import { IDEA_STAGE_LABELS, RAIL_LABELS } from "@/lib/rail";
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
    <Suspense fallback={<div className="cor" />}>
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

  const lastSyncAt = state?.lastSyncAt?.toISOString() ?? null;
  const live = !paused && data.running.length > 0;

  return (
    <Shell
      wide
      lastSyncAt={lastSyncAt}
      waiting={data.te_toca.count > 0 ? { count: data.te_toca.count, href: "#te-toca" } : null}
    >
      <AutoRefresh />
      <UpdateNotice state={state} />
      <main className="mx-auto flex w-full max-w-6xl flex-1 flex-col gap-10 px-4 pt-6 pb-16 sm:px-8">
        <section className="flex flex-col gap-3">
          <Link href="/" className="cor-cap inline-flex min-h-11 items-center hover:text-[var(--cor-text)]">
            ← CORRIENTE
          </Link>
          <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
            <h1 className="cor-h1 flex items-center gap-4">
              <Logo slug={project.slug} title={project.title} />
              {project.title}
            </h1>
            <span className={cn("cor-state", live ? "live" : undefined)}>
              {paused ? "En pausa · se reanuda en Plania" : live ? "En marcha" : "Quieto"}
            </span>
          </div>
          {project.headline && <p className="cor-text text-lg">{project.headline}</p>}
          {data.rail.next_key && (
            <p className="cor-cap">
              SIGUE <span className="cor-key">{data.rail.next_key}</span>
            </p>
          )}
        </section>

        {data.te_toca.count > 0 && (
          <section id="te-toca" className="cor-card you flex scroll-mt-6 flex-col gap-3 p-5">
            <h2 className="cor-label amber">Te toca · {data.te_toca.count}</h2>
            <ul className="cor-list">
              {data.te_toca.items.map((item, i) => (
                <li key={i} className="flex items-center gap-3 py-2.5 text-sm">
                  <span aria-hidden className="cor-you flat" />
                  <span className="min-w-0 flex-1">{item.title}</span>
                  <span className="cor-state amber shrink-0">
                    {TE_TOCA_VERBS[item.kind]} · {RAIL_LABELS[item.column]}
                  </span>
                </li>
              ))}
              {data.te_toca.items.length < data.te_toca.count && (
                <li className="cor-cap py-2.5">y {data.te_toca.count - data.te_toca.items.length} más</li>
              )}
            </ul>
            <p className="cor-cap">Se responde en Plania.</p>
          </section>
        )}

        <div className="grid gap-10 md:grid-cols-2">
          <Section title="Trabajando ahora" tone="violet">
            {data.running.length === 0 ? (
              <Empty>Ningún agente trabajando.</Empty>
            ) : (
              <ul className="cor-list">
                {data.running.map((r, i) => (
                  <li key={i} className="flex items-center gap-3 py-3 text-sm">
                    <span aria-hidden className="cor-agent" />
                    <span className="min-w-0 flex-1">
                      <span className="font-medium">{r.agent}</span>
                      {r.role && <span className="cor-muted"> · {r.role}</span>}
                      <span className="cor-key ml-2">{r.task_key}</span>
                    </span>
                    <span className="cor-cap shrink-0">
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
              <ul className="cor-list">
                {openPrs.map((i) => (
                  <li key={i.key} className="flex items-baseline gap-3 py-3 text-sm">
                    <a href={i.pr!.url} target="_blank" rel="noreferrer noopener" className="cor-key hover:underline">
                      #{i.pr!.number}
                    </a>
                    <span className="min-w-0 truncate">{i.title}</span>
                    <span className="cor-state ml-auto shrink-0">{PR_STATE_LABELS[i.pr!.state]}</span>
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
            <ul className="cor-list">
              {data.initiatives.map((i) => (
                <li key={i.key} className="grid gap-1 py-3 sm:grid-cols-[6rem_1fr_auto] sm:items-baseline sm:gap-4">
                  <span className="cor-key">{i.key}</span>
                  <div className="min-w-0">
                    <p className="text-sm font-medium">{i.title}</p>
                    {i.next_action && <p className="cor-text">Siguiente: {i.next_action}</p>}
                  </div>
                  <div className="flex items-baseline gap-3 sm:justify-end">
                    <span className="cor-state">{i.status}</span>
                    {i.pr && (
                      <a href={i.pr.url} target="_blank" rel="noreferrer noopener" className="cor-cap hover:underline">
                        PR #{i.pr.number} · {PR_STATE_LABELS[i.pr.state]}
                      </a>
                    )}
                  </div>
                </li>
              ))}
            </ul>
          )}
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
                    <h3 className="cor-label">
                      {IDEA_STAGE_LABELS[stage]} <span className="tabular-nums">· {ideas.length}</span>
                    </h3>
                    <ul className="flex flex-col gap-1.5">
                      {ideas.map((idea) => (
                        <li
                          key={idea.key}
                          className="cor-card px-3 py-2 text-sm"
                          title={fromLightByKey.get(idea.key) ? `Dejada en Light: ${fromLightByKey.get(idea.key)}` : undefined}
                        >
                          <span className="cor-key mr-2">{idea.key}</span>
                          {idea.title}
                          {(idea.from_light || fromLightByKey.has(idea.key)) && <span className="cor-cap ml-2">· desde Light</span>}
                        </li>
                      ))}
                    </ul>
                  </div>
                );
              })}
            </div>
          )}
        </Section>

        <div className="grid gap-10 lg:grid-cols-2">
          <Section title="Mis ideas">
            <MyIdeas ideas={lightIdeas} projects={[project]} showProject={false} />
          </Section>
          <Section title="Actividad">
            <ActivityFeed rows={feed} />
          </Section>
        </div>
      </main>
      <IdeaBar projects={[{ slug: project.slug, title: project.title }]} defaultProject={project.slug} />
    </Shell>
  );
}

function Section({ title, tone, children }: { title: string; tone?: "violet"; children: ReactNode }) {
  return (
    <section className="flex flex-col gap-2">
      <h2 className={cn("cor-label", tone)}>{title}</h2>
      {children}
    </section>
  );
}

function Empty({ children }: { children: ReactNode }) {
  return <p className="cor-text py-3">{children}</p>;
}
