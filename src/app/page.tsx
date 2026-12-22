import Link from "next/link";
import { Suspense, ViewTransition } from "react";
import { NoAccess } from "@/components/auth/no-access";
import { ActivityFeed } from "@/components/screen/activity-feed";
import { Briefing, HomeClock, PulseRing, PulseStrip, TodayDelta, type Fact } from "@/components/screen/hero-facts";
import { IdeasOnTheWay, Runs, StuckList, TocaHero, Total, WaitingList } from "@/components/screen/home";
import { IdeaBar } from "@/components/screen/idea-bar";
import { EmptyState, UpdateNotice } from "@/components/screen/notices";
import { Shell, waitingOf } from "@/components/screen/shell";
import { HomeSkeleton } from "@/components/screen/skeletons";
import { Stream } from "@/components/screen/stream";
import { unansweredFirst } from "@/lib/answers";
import { isPaused, openPrsOf, runningAcross, sparkOf, stuckOf, waitingAcross } from "@/lib/insight";
import { readAnswers, readFeed, readHome, readIdeaQuota, readPulse, requestTime } from "@/server/screen-data";
import { requireViewer } from "@/server/viewer";

/** Enough of the feed for a day's pulse; the aside shows the first few lines. */
const FEED_LIMIT = 200;
const FEED_SHOWN = 5;

/** Home: what Plania local last reported, and what waits on the owner first. */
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

  const [{ state, projects }, feed, pulse, quota, answers] = await Promise.all([readHome(), readFeed(null, FEED_LIMIT), readPulse(), readIdeaQuota(), readAnswers()]);
  const synced = !!state?.lastSyncAt;
  // Dates what looks stuck and where the sparklines end. The request is already dynamic (the session was read).
  const now = requestTime();

  const all = waitingAcross(projects);
  const waiting = { ...all, items: unansweredFirst(all.items, answers) };
  const runs = runningAcross(projects);
  const live = runs.filter((r) => !r.paused).length;
  const prs = projects.filter((p) => !isPaused(p)).reduce((n, p) => n + openPrsOf(p.data).length, 0);
  const facts: Fact[] = feed.map((a) => ({ at: a.at.getTime(), kind: a.kind, line: a.line, slug: a.projectSlug }));
  const titles = Object.fromEntries(projects.map((p) => [p.slug, p.title]));
  const stuck = projects.flatMap((p) => stuckOf(p, now).map((s) => ({ ...s, slug: p.slug, project: p.title })));

  return (
    <Shell active="corriente" wide pulse={pulse} waiting={waitingOf(projects)}>
      <UpdateNotice state={state} />
      {!synced ? (
        <main className="flex flex-1 flex-col justify-center">
          <EmptyState rejected={state?.lastOk === false} />
        </main>
      ) : (
        <ViewTransition enter="lt-in" default="none">
          <div className="lt-home">
            <main className="lt-home-main">
              <TocaHero {...waiting} answers={answers} headline={state?.headline ?? null} />
              <WaitingList items={waiting.items} more={waiting.more} answers={answers} />
              <div className="lt-phone">
                <Runs runs={runs} compact />
              </div>
              <Stream projects={projects} sparks={new Map(projects.map((p) => [p.slug, sparkOf(feed, p.slug, now)]))} now={now} />
              {projects.length > 0 && <IdeaBar projects={projects.map((p) => ({ slug: p.slug, title: p.title }))} quota={quota} />}
            </main>

            <aside className="lt-home-side lt-home-pulse" aria-label="Pulso">
              <PulseRing rows={facts} running={live} waiting={waiting.count} prs={prs} />
              <PulseStrip rows={facts} />
              {state?.totals && (
                <dl className="lt-totals">
                  <Total label="En revisión" value={state.totals.in_review} order={1}>
                    <TodayDelta rows={facts} tone="pr" />
                  </Total>
                  <Total label="Abiertos" value={state.totals.open} order={2}>
                    <TodayDelta rows={facts} tone="idea" />
                  </Total>
                  <Total label="Hechos" value={state.totals.done} order={3}>
                    <TodayDelta rows={facts} tone="done" good />
                  </Total>
                </dl>
              )}
              <IdeasOnTheWay projects={projects} />
              <StuckList stuck={stuck} />
            </aside>

            <aside className="lt-home-side lt-home-now" aria-label="Ahora">
              <div className="lt-desk lt-home-clock">
                <HomeClock syncAt={pulse.syncAt} />
                <Briefing rows={facts} />
              </div>
              <div className="lt-desk">
                <Runs runs={runs} />
              </div>
              <section className="lt-glass flat lt-home-feed" aria-labelledby="actividad-h">
                <div className="lt-card-head">
                  <h2 id="actividad-h" className="cor-label">
                    Actividad
                  </h2>
                  <Link href="/ideas" className="lt-cap lt-more">
                    ver todo →
                  </Link>
                </div>
                <ActivityFeed
                  rows={feed.slice(0, FEED_SHOWN).map((a) => ({ id: a.id, slug: a.projectSlug, at: a.at.toISOString(), kind: a.kind, line: a.line }))}
                  titles={titles}
                />
              </section>
              <Link href="/respuestas" className="lt-cap lt-more">
                Lo que respondiste →
              </Link>
            </aside>
          </div>
        </ViewTransition>
      )}
    </Shell>
  );
}
