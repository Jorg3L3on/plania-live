import type { Metadata } from "next";
import { Suspense, ViewTransition } from "react";
import { NoAccess } from "@/components/auth/no-access";
import { ActivityFeed } from "@/components/screen/activity-feed";
import { IdeaBar } from "@/components/screen/idea-bar";
import { ideaProjects, ideaViews } from "@/components/screen/idea-views";
import { LocalTime } from "@/components/screen/local-time";
import { MyIdeas } from "@/components/screen/my-ideas";
import { UpdateNotice } from "@/components/screen/notices";
import { Sect } from "@/components/screen/project";
import { Shell, waitingOf } from "@/components/screen/shell";
import { ListSkeleton } from "@/components/screen/skeletons";
import { readFeed, readHome, readIdeaQuota, readIdeas, readPulse } from "@/server/screen-data";
import { requireViewer } from "@/server/viewer";

export const metadata: Metadata = { title: "Ideas · Plania Light" };

/** The latest events across projects; each project's page keeps its own feed. */
const FEED_LIMIT = 60;

/** «Ideas»: the composer first, then what was left from Light and what Plania did with it, beside the activity. */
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
  const level = quota.used >= quota.limit ? " bad" : quota.used >= quota.limit - 3 ? " warn" : "";

  return (
    <Shell active="ideas" wide pulse={pulse} waiting={waitingOf(projects)}>
      <UpdateNotice state={state} />
      <ViewTransition enter="lt-in" default="none">
        <section className="lt-ideas-top" aria-label="Dejar idea">
          <div>
            <h1 className="cor-h2">
              Deja una idea. <span className="cor-muted">Plania la recoge sola.</span>
            </h1>
            {projects.length > 0 ? (
              <IdeaBar projects={projects.map((p) => ({ slug: p.slug, title: p.title }))} quota={quota} hero />
            ) : (
              <p className="cor-text">Cuando Plania envíe su primera foto podrás dejar ideas para sus proyectos.</p>
            )}
            <div className="lt-quota">
              <span className="cor-cap">
                {quota.used} de {quota.limit} hoy
              </span>
              <span className={`lt-meter${level}`} role="meter" aria-label="Ideas de hoy" aria-valuemin={0} aria-valuemax={quota.limit} aria-valuenow={quota.used}>
                <span style={{ transform: `scaleX(${Math.min(1, quota.used / quota.limit)})` }} />
              </span>
              <span className="cor-cap">
                {quota.resetAt ? (
                  <>
                    la cuenta se reinicia a las <LocalTime iso={quota.resetAt.toISOString()} /> ·{" "}
                  </>
                ) : null}
                Plania las recoge en su próxima sincronización
              </span>
            </div>
          </div>
        </section>
        <main className="lt-main pt-8">
          <div className="lt-col">
            <Sect title="Mis ideas" count={ideas.length}>
              <MyIdeas ideas={ideaViews(ideas)} projects={ideaProjects(projects)} filters />
            </Sect>
          </div>
          <aside className="lt-aside" aria-label="Actividad reciente">
            <Sect title="Actividad reciente">
              {synced ? (
                <ActivityFeed
                  rows={feed.map((a) => ({ id: a.id, slug: a.projectSlug, at: a.at.toISOString(), kind: a.kind, line: a.line }))}
                  titles={Object.fromEntries(projects.map((p) => [p.slug, p.title]))}
                  filters
                  byDay
                />
              ) : (
                <p className="cor-text">Aún no hay foto de Plania.</p>
              )}
            </Sect>
          </aside>
        </main>
      </ViewTransition>
    </Shell>
  );
}
