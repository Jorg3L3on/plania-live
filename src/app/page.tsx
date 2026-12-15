import Link from "next/link";
import { Suspense, ViewTransition } from "react";
import { NoAccess } from "@/components/auth/no-access";
import { ActivityFeed } from "@/components/screen/activity-feed";
import { Briefing, PulseChart, TodayDelta, type Fact } from "@/components/screen/hero-facts";
import { Funnel, Inbox, Runs, StuckCard, Tile } from "@/components/screen/home";
import { IdeaBar } from "@/components/screen/idea-bar";
import { TodayLabel } from "@/components/screen/local-time";
import { EmptyState, UpdateNotice } from "@/components/screen/notices";
import { Shell, waitingOf } from "@/components/screen/shell";
import { HomeSkeleton } from "@/components/screen/skeletons";
import { Stream } from "@/components/screen/stream";
import { runningAcross, sparkOf, stuckOf, waitingAcross } from "@/lib/insight";
import { readFeed, readHome, readIdeaQuota, readPulse, requestTime } from "@/server/screen-data";
import { requireViewer } from "@/server/viewer";

/** Enough of the feed for a day's pulse; the aside shows the first few lines. */
const FEED_LIMIT = 200;
const FEED_SHOWN = 8;

/** Read-only home: what Plania local last reported. Nothing here makes Plania do anything. */
export default function Home() {
  return (
    <Suspense
      fallback={
        <ViewTransition exit="lt-out" default="none">
          <HomeSkeleton />
        </ViewTransition>
      }
    >
      <HomeContent />
    </Suspense>
  );
}

async function HomeContent() {
  const viewer = await requireViewer();
  if (viewer.access !== "owner") return <NoAccess name={viewer.name} />;

  const [{ state, projects }, feed, pulse, quota] = await Promise.all([readHome(), readFeed(null, FEED_LIMIT), readPulse(), readIdeaQuota()]);
  const synced = !!state?.lastSyncAt;
  // Dates what looks stuck and where the sparklines end. The request is already dynamic (the session was read).
  const now = requestTime();

  const waiting = waitingAcross(projects);
  const facts: Fact[] = feed.map((a) => ({ at: a.at.getTime(), kind: a.kind, line: a.line, slug: a.projectSlug }));
  const titles = Object.fromEntries(projects.map((p) => [p.slug, p.title]));
  const stuck = projects.flatMap((p) => stuckOf(p, now).map((s) => ({ ...s, slug: p.slug, project: p.title })));

  return (
    <Shell active="corriente" wide pulse={pulse} waiting={waitingOf(projects)}>
      <div className="cor-aura" aria-hidden />
      <UpdateNotice state={state} />
      {!synced ? (
        <main className="flex flex-1 flex-col justify-center">
          <EmptyState rejected={state?.lastOk === false} />
        </main>
      ) : (
        <ViewTransition enter="lt-in" default="none">
          <section className="lt-hero" aria-label="Ahora">
            <div className="lt-hero-main">
              <span className="cor-label">
                Ahora
                <TodayLabel />
              </span>
              <h1 className="cor-h1 lt-rise">
                {state?.headline?.primary}
                {state?.headline?.waiting && (
                  <>
                    <br />
                    <span className="cor-amber">{state.headline.waiting}</span>
                  </>
                )}
              </h1>
              <Briefing rows={facts} />
            </div>
            {state?.totals && (
              <dl className="lt-tiles">
                <Tile label="En revisión" value={state.totals.in_review} order={1}>
                  <TodayDelta rows={facts} tone="pr" />
                </Tile>
                <Tile label="Abiertos" value={state.totals.open} order={2}>
                  <TodayDelta rows={facts} tone="idea" />
                </Tile>
                <Tile label="Hechos" value={state.totals.done} order={3}>
                  <TodayDelta rows={facts} tone="done" good />
                </Tile>
              </dl>
            )}
          </section>
          <main className="lt-main">
            <div className="lt-col">
              <Stream projects={projects} sparks={new Map(projects.map((p) => [p.slug, sparkOf(feed, p.slug, now)]))} now={now} />
              <div className="lt-pair lt-dim">
                <section className="lt-card" aria-label="Pulso de 24 horas">
                  <PulseChart rows={facts} />
                </section>
                <Funnel projects={projects} />
              </div>
            </div>
            <aside className="lt-aside" aria-label="Lo que pide atención">
              <Inbox {...waiting} />
              <Runs runs={runningAcross(projects)} />
              <StuckCard stuck={stuck} />
              <section className="flex flex-col" aria-labelledby="actividad-h">
                <div className="lt-card-head px-0.5 pb-1.5">
                  <h2 id="actividad-h" className="cor-label">
                    Actividad
                  </h2>
                  <Link href="/ideas" className="cor-cap inline-flex min-h-7 items-center hover:text-[var(--cor-text)]">
                    ver todo →
                  </Link>
                </div>
                <ActivityFeed
                  rows={feed.slice(0, FEED_SHOWN).map((a) => ({ id: a.id, slug: a.projectSlug, at: a.at.toISOString(), kind: a.kind, line: a.line }))}
                  titles={titles}
                />
              </section>
            </aside>
          </main>
        </ViewTransition>
      )}
      {synced && projects.length > 0 && <IdeaBar projects={projects.map((p) => ({ slug: p.slug, title: p.title }))} quota={quota} />}
    </Shell>
  );
}
