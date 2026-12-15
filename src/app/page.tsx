import { Suspense } from "react";
import { NoAccess } from "@/components/auth/no-access";
import { AutoRefresh } from "@/components/screen/auto-refresh";
import { ActivityFeed } from "@/components/screen/activity-feed";
import { IdeaBar } from "@/components/screen/idea-bar";
import { MyIdeas } from "@/components/screen/my-ideas";
import { EmptyState, UpdateNotice } from "@/components/screen/notices";
import { Shell } from "@/components/screen/shell";
import { Stream } from "@/components/screen/stream";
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
  const waitingCount = projects.reduce((n, p) => n + p.data.te_toca.count, 0);
  const firstWaiting = projects.find((p) => p.data.te_toca.count > 0);

  return (
    <Shell
      active="corriente"
      wide
      lastSyncAt={lastSyncAt}
      waiting={firstWaiting ? { count: waitingCount, href: `/p/${firstWaiting.slug}` } : null}
    >
      <AutoRefresh />
      <div className="cor-aura" aria-hidden />
      <UpdateNotice state={state} />
      <main className="flex flex-1 flex-col">
        {!lastSyncAt ? (
          <EmptyState />
        ) : (
          <>
            <section className="cor-hero" aria-label="Ahora">
              <h1 className="cor-h1">
                {state?.headline?.primary}
                {state?.headline?.waiting && (
                  <>
                    <br />
                    <span className="cor-amber">{state.headline.waiting}</span>
                  </>
                )}
              </h1>
              {state?.totals && (
                <dl className="cor-totals">
                  <Total label="En revisión" value={state.totals.in_review} />
                  <Total label="Abiertos" value={state.totals.open} />
                  <Total label="Hechos" value={state.totals.done} />
                </dl>
              )}
            </section>
            <Stream projects={projects} />
          </>
        )}
        {(lastSyncAt || ideas.length > 0) && (
          <div className="cor-below">
            <section className="flex flex-col gap-2">
              <h2 className="cor-label">Mis ideas</h2>
              <MyIdeas ideas={ideas} projects={projects} />
            </section>
            {lastSyncAt && (
              <section className="flex flex-col gap-2">
                <h2 className="cor-label">Actividad reciente</h2>
                <ActivityFeed rows={feed} titles={new Map(projects.map((p) => [p.slug, p.title]))} />
              </section>
            )}
          </div>
        )}
      </main>
      {lastSyncAt && projects.length > 0 && <IdeaBar projects={projects.map((p) => ({ slug: p.slug, title: p.title }))} />}
    </Shell>
  );
}

const nf = new Intl.NumberFormat("es");

function Total({ label, value }: { label: string; value: number }) {
  return (
    <div>
      <dt className="cor-label">{label}</dt>
      <dd className="cor-figure">{nf.format(value)}</dd>
    </div>
  );
}

function HomeSkeleton() {
  return (
    <div className="cor">
      <div className="animate-pulse px-8 pt-24">
        <div className="h-12 w-2/3 rounded bg-[var(--cor-raised)]" />
        <div className="mt-3 h-12 w-1/2 rounded bg-[var(--cor-raised)]" />
        <div className="mt-10 space-y-3">
          {[0, 1, 2].map((i) => (
            <div key={i} className="h-20 rounded-xl bg-[var(--cor-surface)]" />
          ))}
        </div>
      </div>
    </div>
  );
}
