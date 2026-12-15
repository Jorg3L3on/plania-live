import { Suspense } from "react";
import { NoAccess } from "@/components/auth/no-access";
import { AutoRefresh } from "@/components/screen/auto-refresh";
import { ActivityFeed } from "@/components/screen/activity-feed";
import { IdeaBar } from "@/components/screen/idea-bar";
import { MyIdeas } from "@/components/screen/my-ideas";
import { EmptyState, UpdateNotice } from "@/components/screen/notices";
import { ProjectList } from "@/components/screen/project-list";
import { Shell } from "@/components/screen/shell";
import { SyncStatus } from "@/components/screen/sync-status";
import { getHomeData, getIdeas, getRecentActivity } from "@/server/screen-data";
import { requireViewer } from "@/server/viewer";

/** The home feed stays short: the full one lives on each project's page. */
const HOME_FEED_LIMIT = 8;

/** Read-only home: what Plania local last reported. Nothing here makes Plania do anything. */
export default function Home() {
  return (
    <Suspense fallback={<HomeSkeleton />}>
      <HomeContent />
    </Suspense>
  );
}

async function HomeContent() {
  const viewer = await requireViewer();
  if (viewer.access !== "owner") return <NoAccess name={viewer.name} />;

  const [{ state, projects }, ideas, { rows: feed }] = await Promise.all([
    getHomeData(),
    getIdeas(),
    getRecentActivity({ limit: HOME_FEED_LIMIT }),
  ]);
  const lastSyncAt = state?.lastSyncAt?.toISOString() ?? null;

  return (
    <Shell>
      <AutoRefresh />
      <main className="flex flex-col gap-8">
        <UpdateNotice state={state} />
        {!lastSyncAt ? (
          <EmptyState />
        ) : (
          <>
            <section className="flex flex-col gap-6 pt-4 sm:flex-row sm:items-start sm:justify-between">
              <div className="flex min-w-0 flex-col gap-1">
                <h1 className="text-2xl leading-tight font-semibold text-balance sm:text-3xl">
                  {state?.headline?.primary}
                </h1>
                {state?.headline?.waiting && (
                  <p className="text-2xl leading-tight font-semibold text-balance text-te-toca sm:text-3xl">
                    {state.headline.waiting}
                  </p>
                )}
                <div className="mt-2">
                  <SyncStatus lastSyncAt={lastSyncAt} />
                </div>
              </div>
              {state?.totals && (
                <dl className="flex shrink-0 gap-6 sm:gap-8">
                  <Total label="En revisión" value={state.totals.in_review} />
                  <Total label="Abiertos" value={state.totals.open} />
                  <Total label="Hechos" value={state.totals.done} />
                </dl>
              )}
            </section>
            {projects.length > 0 && <IdeaBar projects={projects.map((p) => ({ slug: p.slug, title: p.title }))} />}
            <ProjectList projects={projects} />
          </>
        )}
        {(lastSyncAt || ideas.length > 0) && (
          <div className="grid gap-8 lg:grid-cols-2">
            <section className="flex flex-col gap-2">
              <h2 className="text-sm font-semibold">Mis ideas</h2>
              <MyIdeas ideas={ideas} projects={projects} />
            </section>
            {lastSyncAt && (
              <section className="flex flex-col gap-2">
                <h2 className="text-sm font-semibold">Actividad reciente</h2>
                <ActivityFeed rows={feed} titles={new Map(projects.map((p) => [p.slug, p.title]))} />
              </section>
            )}
          </div>
        )}
      </main>
    </Shell>
  );
}

function Total({ label, value }: { label: string; value: number }) {
  return (
    <div className="flex flex-col sm:items-end">
      <dd className="text-3xl font-semibold tabular-nums">{value}</dd>
      <dt className="text-xs text-muted-foreground">{label}</dt>
    </div>
  );
}

function HomeSkeleton() {
  return (
    <div className="mx-auto w-full max-w-6xl animate-pulse px-4 pt-20 sm:px-6">
      <div className="h-8 w-2/3 rounded bg-muted" />
      <div className="mt-3 h-8 w-1/2 rounded bg-muted" />
      <div className="mt-10 space-y-3">
        {[0, 1, 2].map((i) => (
          <div key={i} className="h-14 rounded-xl bg-muted/60" />
        ))}
      </div>
    </div>
  );
}
