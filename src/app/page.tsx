import { Suspense } from "react";
import { NoAccess } from "@/components/auth/no-access";
import { AutoRefresh } from "@/components/screen/auto-refresh";
import { IdeaBar } from "@/components/screen/idea-bar";
import { EmptyState, UpdateNotice } from "@/components/screen/notices";
import { Shell, waitingOf } from "@/components/screen/shell";
import { Stream } from "@/components/screen/stream";
import { getHomeData } from "@/server/screen-data";
import { requireViewer } from "@/server/viewer";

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

  const { state, projects } = await getHomeData();
  const lastSyncAt = state?.lastSyncAt?.toISOString() ?? null;

  return (
    <Shell
      active="corriente"
      wide
      lastSyncAt={lastSyncAt}
      waiting={waitingOf(projects)}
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
