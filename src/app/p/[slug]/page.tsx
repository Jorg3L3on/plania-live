import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Suspense, ViewTransition } from "react";
import { NoAccess } from "@/components/auth/no-access";
import { OrbitasPanel } from "@/components/orbitas/panel";
import { ActivityFeed } from "@/components/screen/activity-feed";
import { IdeaBar } from "@/components/screen/idea-bar";
import { RelativeTime } from "@/components/screen/local-time";
import { ideaProjects, ideaViews } from "@/components/screen/idea-views";
import { Logo } from "@/components/screen/logo";
import { MyIdeas } from "@/components/screen/my-ideas";
import { UpdateNotice } from "@/components/screen/notices";
import { IdeaPipeline, InitiativeCard, NowPanel, Sect } from "@/components/screen/project";
import { Shell } from "@/components/screen/shell";
import { ProjectSkeleton } from "@/components/screen/skeletons";
import { openPrsOf } from "@/lib/insight";
import { readFeed, readHome, readIdeaQuota, readIdeas, readPulse } from "@/server/screen-data";
import { requireViewer } from "@/server/viewer";

const PROJECT_FEED_LIMIT = 60;
const SLUG = /^[a-z0-9][a-z0-9-]{0,62}$/;

/** The tab's name is the slug, capitalised: the real title needs the session, and a title is public. */
export async function generateMetadata({ params }: PageProps<"/p/[slug]">): Promise<Metadata> {
  const { slug } = await params;
  const name = SLUG.test(slug) ? slug.charAt(0).toUpperCase() + slug.slice(1) : "Proyecto";
  return { title: `${name} · Plania Light` };
}

export default function ProjectPage({ params }: PageProps<"/p/[slug]">) {
  return (
    <Suspense
      fallback={
        <ViewTransition exit="lt-out" default="none">
          <ProjectSkeleton />
        </ViewTransition>
      }
    >
      <ProjectContent params={params} />
    </Suspense>
  );
}

async function ProjectContent({ params }: Pick<PageProps<"/p/[slug]">, "params">) {
  const viewer = await requireViewer();
  if (viewer.access !== "owner") return <NoAccess name={viewer.name} />;

  const { slug } = await params;
  if (!SLUG.test(slug)) notFound();
  const [{ state, projects }, lightIdeas, feed, pulse, quota] = await Promise.all([
    readHome(),
    readIdeas(slug),
    readFeed(slug, PROJECT_FEED_LIMIT),
    readPulse(),
    readIdeaQuota(),
  ]);
  const project = projects.find((p) => p.slug === slug);
  if (!project) notFound();

  const { data } = project;
  const paused = project.paused || data.rail.paused;
  const live = !paused && data.running.length > 0;
  const prs = openPrsOf(data).length;
  const tocaFor = (title: string) => data.te_toca.items.find((t) => t.title.toLowerCase().includes(title.toLowerCase()));

  return (
    <Shell wide pulse={pulse} waiting={data.te_toca.count > 0 ? { count: data.te_toca.count, href: "#te-toca" } : null}>
      <UpdateNotice state={state} />
      <header className="lt-proj-head">
        <Link href="/" className="cor-cap inline-flex min-h-11 items-center hover:text-[var(--cor-text)]">
          ← CORRIENTE
        </Link>
        <h1>
          <ViewTransition name={`logo-${project.slug}`} share="lt-morph" default="none">
            <Logo slug={project.slug} title={project.title} size="md" />
          </ViewTransition>
          <span className="cor-ellipsis">{project.title}</span>
        </h1>
        <span className={`cor-state${live ? " live" : ""}`}>{paused ? "En pausa · se reanuda en Plania" : live ? "En marcha" : "Quieto"}</span>
        {project.headline && <p className="cor-text cor-ellipsis min-w-0 flex-1">{project.headline}</p>}
        <dl className="lt-stats">
          <div>
            <dd>{data.initiatives.length}</dd>
            <dt>{data.initiatives.length === 1 ? "iniciativa" : "iniciativas"}</dt>
          </div>
          <div>
            <dd>{data.ideas.length}</dd>
            <dt>{data.ideas.length === 1 ? "idea" : "ideas"}</dt>
          </div>
          <div>
            <dd>{prs}</dd>
            <dt>{prs === 1 ? "PR abierto" : "PRs abiertos"}</dt>
          </div>
          <div>
            <dd className="!text-[13px] !font-normal">
              <RelativeTime iso={project.changedAt.toISOString()} />
            </dd>
            <dt>último cambio</dt>
          </div>
        </dl>
      </header>
      <ViewTransition enter="lt-in" default="none">
        <div className="lt-split lt-dim">
          <OrbitasPanel data={data} paused={paused} now={state?.lastSyncAt?.getTime() ?? 0} />
          <NowPanel data={data} paused={paused} />
        </div>
        <main className="lt-main pt-8">
          <div className="lt-col">
            <Sect title="Iniciativas abiertas" count={data.initiatives.length}>
              {data.initiatives.length === 0 ? (
                <p className="cor-text">Sin iniciativas abiertas.</p>
              ) : (
                data.initiatives.map((i) => <InitiativeCard key={i.key} i={i} toca={tocaFor(i.title)} />)
              )}
            </Sect>
            <Sect id="ideas" title="Ideas por etapa" count={data.ideas.length}>
              {data.ideas.length === 0 ? <p className="cor-text">Sin ideas abiertas. Deja una abajo.</p> : <IdeaPipeline ideas={data.ideas} />}
            </Sect>
            <Sect title="Mis ideas" count={lightIdeas.length}>
              <MyIdeas ideas={ideaViews(lightIdeas)} projects={ideaProjects([project])} showProject={false} />
            </Sect>
          </div>
          <aside className="lt-aside" aria-label="Actividad">
            <Sect title="Actividad">
              <ActivityFeed
                rows={feed.map((a) => ({ id: a.id, slug: a.projectSlug, at: a.at.toISOString(), kind: a.kind, line: a.line }))}
                filters
                byDay
              />
            </Sect>
          </aside>
        </main>
      </ViewTransition>
      <IdeaBar projects={[{ slug: project.slug, title: project.title }]} defaultProject={project.slug} quota={quota} />
    </Shell>
  );
}
