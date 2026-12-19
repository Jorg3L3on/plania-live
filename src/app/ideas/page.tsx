import type { Metadata } from "next";
import { Suspense, ViewTransition } from "react";
import { NoAccess } from "@/components/auth/no-access";
import { ActivityFeed } from "@/components/screen/activity-feed";
import { IdeaBar } from "@/components/screen/idea-bar";
import { IdeaFigures } from "@/components/screen/idea-figures";
import { ideaProjects, ideaViews } from "@/components/screen/idea-views";
import { MyIdeas } from "@/components/screen/my-ideas";
import { UpdateNotice } from "@/components/screen/notices";
import { Shell, waitingOf } from "@/components/screen/shell";
import { ListSkeleton } from "@/components/screen/skeletons";
import { funnelOf } from "@/lib/insight";
import { readFeed, readHome, readIdeaQuota, readIdeas, readPulse } from "@/server/screen-data";
import { requireViewer } from "@/server/viewer";

export const metadata: Metadata = { title: "Ideas · Plania Light" };

/** The latest events across projects; each project's page keeps its own feed. */
const FEED_LIMIT = 60;

/**
 * «Ideas», three columns (stacked on a phone, the composer first): today's quota and the ideas on their way, unboxed;
 * the composer as the hero card and «Mis ideas» under it; the recent activity beside them.
 */
export default function IdeasPage() {
  return (
    <Suspense
      fallback={
        <ViewTransition exit="lt-out" default="none">
          <ListSkeleton active="ideas" />
        </ViewTransition>
      }
    >
      <IdeasContent />
    </Suspense>
  );
}

async function IdeasContent() {
  const viewer = await requireViewer();
  if (viewer.access !== "owner") return <NoAccess name={viewer.name} />;

  const [{ state, projects }, ideas, feed, pulse, quota] = await Promise.all([readHome(), readIdeas(null), readFeed(null, FEED_LIMIT), readPulse(), readIdeaQuota()]);
  const synced = !!state?.lastSyncAt;
  const views = ideaViews(ideas);

  return (
    <Shell active="ideas" wide pulse={pulse} waiting={waitingOf(projects)}>
      <UpdateNotice state={state} />
      <ViewTransition enter="lt-in" default="none">
        <div className="lt-ideas">
          <aside className="lt-ideas-side" aria-label="Tus ideas en cifras">
            <IdeaFigures
              quota={{ used: quota.used, limit: quota.limit, resetAt: quota.resetAt?.toISOString() ?? null }}
              ideas={views}
              funnel={funnelOf(projects)}
            />
          </aside>

          <main className="lt-ideas-main">
            {projects.length > 0 ? (
              <IdeaBar projects={projects.map((p) => ({ slug: p.slug, title: p.title }))} quota={quota} hero />
            ) : (
              <section className="lt-glass lt-composer hero" aria-labelledby="nueva-h">
                <div className="lt-composer-head">
                  <span className="cor-label">Dejar idea</span>
                </div>
                <h1 id="nueva-h" className="cor-h1 lt-composer-title">
                  Deja una idea. <span className="cor-muted">Plania la recoge sola.</span>
                </h1>
                <p className="cor-text">Cuando Plania envíe su primera foto podrás dejar ideas para sus proyectos.</p>
              </section>
            )}
            <section className="lt-glass lt-mine" aria-label="Mis ideas">
              <MyIdeas ideas={views} projects={ideaProjects(projects)} filters heading="Mis ideas" />
            </section>
          </main>

          <aside className="lt-ideas-side lt-ideas-feed" aria-labelledby="act-h">
            <div className="lt-ideas-feed-head">
              <h2 id="act-h" className="cor-label">
                Actividad reciente
              </h2>
              <span className="lt-cap">{FEED_LIMIT} últimas</span>
            </div>
            {synced ? (
              <ActivityFeed
                rows={feed.map((a) => ({ id: a.id, slug: a.projectSlug, at: a.at.toISOString(), kind: a.kind, line: a.line }))}
                titles={Object.fromEntries(projects.map((p) => [p.slug, p.title]))}
                filters
                byDay
                boxToday
              />
            ) : (
              <p className="lt-cap">Aún no hay foto de Plania.</p>
            )}
          </aside>
        </div>
      </ViewTransition>
    </Shell>
  );
}
