import type { Metadata } from "next";
import { Suspense } from "react";
import { NoAccess } from "@/components/auth/no-access";
import { AutoRefresh } from "@/components/screen/auto-refresh";
import { ActivityFeed } from "@/components/screen/activity-feed";
import { IdeaBar } from "@/components/screen/idea-bar";
import { MyIdeas } from "@/components/screen/my-ideas";
import { UpdateNotice } from "@/components/screen/notices";
import { Shell, waitingOf } from "@/components/screen/shell";
import { getHomeData, getIdeas, getRecentActivity } from "@/server/screen-data";
import { requireViewer } from "@/server/viewer";

export const metadata: Metadata = { title: "Ideas · Plania Light" };

/** The latest events across projects; each project's page keeps its own full feed. */
const FEED_LIMIT = 30;

/** «Ideas»: what was left from Light and what Plania did with it, beside the recent activity. Read-only but for the bar. */
export default function IdeasPage() {
  return (
    <Suspense fallback={<div className="cor" />}>
      <IdeasContent />
    </Suspense>
  );
}

async function IdeasContent() {
  const viewer = await requireViewer();
  if (viewer.access !== "owner") return <NoAccess name={viewer.name} />;

  const [{ state, projects }, ideas, { rows: feed }] = await Promise.all([
    getHomeData(),
    getIdeas(),
    getRecentActivity({ limit: FEED_LIMIT }),
  ]);
  const lastSyncAt = state?.lastSyncAt?.toISOString() ?? null;

  return (
    <Shell active="ideas" wide lastSyncAt={lastSyncAt} waiting={waitingOf(projects)}>
      <AutoRefresh />
      <UpdateNotice state={state} />
      <main className="cor-below flex-1 content-start">
        <section className="flex flex-col gap-2">
          <h1 className="cor-label">Mis ideas</h1>
          <MyIdeas ideas={ideas} projects={projects} />
        </section>
        <section className="flex flex-col gap-2">
          <h2 className="cor-label">Actividad reciente</h2>
          {lastSyncAt ? (
            <ActivityFeed rows={feed} titles={new Map(projects.map((p) => [p.slug, p.title]))} />
          ) : (
            <p className="cor-text py-3">Aún no hay foto de Plania.</p>
          )}
        </section>
      </main>
      {projects.length > 0 && <IdeaBar projects={projects.map((p) => ({ slug: p.slug, title: p.title }))} />}
    </Shell>
  );
}
