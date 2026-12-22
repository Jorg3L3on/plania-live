import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Suspense, ViewTransition } from "react";
import { NoAccess } from "@/components/auth/no-access";
import { OrbitasPanel } from "@/components/orbitas/panel";
import { ActivityFeed } from "@/components/screen/activity-feed";
import { IdeaBar } from "@/components/screen/idea-bar";
import { ShortAge } from "@/components/screen/local-time";
import { ideaProjects, ideaViews } from "@/components/screen/idea-views";
import { Logo } from "@/components/screen/logo";
import { MyIdeas } from "@/components/screen/my-ideas";
import { UpdateNotice } from "@/components/screen/notices";
import { IdeaPipeline, NowPanel, Sect } from "@/components/screen/project";
import { Shell } from "@/components/screen/shell";
import { ProjectSkeleton } from "@/components/screen/skeletons";
import { openPrsOf } from "@/lib/insight";
import { readAnswers, readFeed, readHome, readIdeaQuota, readIdeas, readPulse } from "@/server/screen-data";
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
  const [home, lightIdeas, feed, pulse, quota, answers] = await Promise.all([
    readHome(),
    readIdeas(slug),
    readFeed(slug, PROJECT_FEED_LIMIT),
    readPulse(),
    readIdeaQuota(),
    readAnswers(),
  ]);
  const project = home.projects.find((p) => p.slug === slug);
  if (!project) notFound();

  const { data } = project;
  const paused = project.paused || data.rail.paused;
  const live = !paused && data.running.length > 0;
  const prs = openPrsOf(data).length;
  const inits = data.initiatives.length;
  const state = paused ? "En pausa · se reanuda en Plania" : live ? "En marcha" : "Quieto";

  return (
    <Shell wide pulse={pulse} waiting={data.te_toca.count > 0 ? { count: data.te_toca.count, href: "#te-toca" } : null}>
      <UpdateNotice state={home.state} />
      <div className="lt-proj">
        <div className="lt-proj-head">
          <Link href="/" className="cor-label lt-proj-back lt-desk">
            ← Corriente
          </Link>
          <Link href="/" className="lt-ctl lt-proj-back-pill lt-phone">
            ← Corriente
          </Link>
          <div className="lt-proj-title">
            <span className="lt-proj-logo">
              <ViewTransition name={`logo-${project.slug}`} share="lt-morph" default="none">
                <Logo slug={project.slug} title={project.title} tone={paused ? "quiet" : undefined} />
              </ViewTransition>
            </span>
            <div className="min-w-0">
              <h1>{project.title}</h1>
              <span className={`lt-proj-state${paused ? " paused" : live ? " live" : ""}`}>
                {state}
                <span className="lt-narrow">
                  {` · ${inits} ${inits === 1 ? "iniciativa" : "iniciativas"}`}
                  {prs > 0 && ` · ${prs} PR`}
                </span>
              </span>
            </div>
          </div>
          {project.headline && <p className="lt-proj-line lt-desk">{project.headline}</p>}
          <dl className="lt-stats lt-desk">
            <div>
              <dt>{inits === 1 ? "iniciativa" : "iniciativas"}</dt>
              <dd>{inits}</dd>
            </div>
            <div>
              <dt>{data.ideas.length === 1 ? "idea" : "ideas"}</dt>
              <dd>{data.ideas.length}</dd>
            </div>
            <div>
              <dt>{prs === 1 ? "PR abierto" : "PRs abiertos"}</dt>
              <dd>{prs}</dd>
            </div>
            <div>
              <dt>último cambio</dt>
              <dd>
                <ShortAge iso={project.changedAt.toISOString()} />
              </dd>
            </div>
          </dl>
        </div>

        <ViewTransition enter="lt-in" default="none">
          <NowPanel slug={slug} data={data} paused={paused} answers={answers} />

          <main className="lt-proj-main">
            <OrbitasPanel slug={slug} data={data} paused={paused} />
            <IdeaPipeline slug={slug} ideas={data.ideas} nextKey={data.rail.next_key} />
            <Sect title="Mis ideas" count={lightIdeas.length}>
              <MyIdeas ideas={ideaViews(lightIdeas)} projects={ideaProjects([project])} showProject={false} />
            </Sect>
            <div className="lt-proj-bar">
              <IdeaBar projects={[{ slug: project.slug, title: project.title }]} defaultProject={project.slug} quota={quota} />
            </div>
          </main>

          <section className="lt-proj-feed" aria-labelledby="act-h">
            <div className="lt-proj-feed-top">
              <h2 id="act-h" className="cor-label">
                Actividad
              </h2>
              {feed.length >= PROJECT_FEED_LIMIT && <span className="lt-cap">{PROJECT_FEED_LIMIT} últimas</span>}
            </div>
            <ActivityFeed
              rows={feed.map((a) => ({ id: a.id, slug: a.projectSlug, at: a.at.toISOString(), kind: a.kind, line: a.line }))}
              filters
              byDay
            />
          </section>
        </ViewTransition>
      </div>
    </Shell>
  );
}
