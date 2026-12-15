import Link from "next/link";
import type { ReactNode } from "react";
import type { ProjectRow, PulseRow } from "@/server/screen-data";
import { SignOutButton } from "@/components/auth/sign-out-button";
import { LivePulse } from "./live-pulse";
import { Palette, PaletteButton } from "./palette";
import { StaleBanner, SyncStatus } from "./sync-status";
import { TabBar } from "./tab-bar";

export type Place = "corriente" | "ideas" | "salud";

/**
 * Plania's Compañía frame: the global header (the name, the places, the live light, what waits on the owner in
 * amber) over a near-black floor, and on a phone a tab bar at the thumb. `wide` pages (the stream) run edge to edge;
 * the rest keep a reading width. Without `pulse` it is the frame alone: what a page shows while its data loads.
 */
export function Shell({
  children,
  active,
  pulse,
  waiting,
  wide = false,
}: {
  children: ReactNode;
  active?: Place;
  /** The snapshot's vital signs. When given, the header is live and the tab keeps itself current. */
  pulse?: PulseRow | null;
  /** Things waiting on the owner on this page, and where the first one is. */
  waiting?: { count: number; href: string } | null;
  wide?: boolean;
}) {
  return (
    <div className="cor">
      <a href="#contenido" className="lt-skip">
        Saltar al contenido
      </a>
      <header className="cor-head">
        <nav className="cor-head-left" aria-label="Plania Light">
          <Link href="/" className="cor-head-name">
            Plania <span>Light</span>
          </Link>
          <Link href="/" className="cor-tab" aria-current={active === "corriente" ? "page" : undefined}>
            Corriente
          </Link>
          <Link href="/ideas" className="cor-tab" aria-current={active === "ideas" ? "page" : undefined}>
            Ideas
          </Link>
          <Link href="/salud" className="cor-tab" aria-current={active === "salud" ? "page" : undefined}>
            Salud
          </Link>
        </nav>
        <div className="cor-head-right">
          <PaletteButton />
          {pulse && <SyncStatus lastSyncAt={pulse.syncAt} />}
          {waiting && waiting.count > 0 && (
            <Link href={waiting.href} className="cor-btn amber">
              <span aria-hidden className="cor-you flat" />
              {waiting.count === 1 ? "1 te espera" : `${waiting.count} te esperan`}
            </Link>
          )}
          {pulse !== undefined && (
            <span className="lt-out">
              <SignOutButton />
            </span>
          )}
        </div>
      </header>
      {pulse && <StaleBanner lastSyncAt={pulse.syncAt} />}
      {pulse && <LivePulse syncAt={pulse.syncAt} waiting={pulse.waiting} rev={`${pulse.dataAt ?? 0}.${pulse.waiting}.${pulse.ideasAt ?? 0}`} />}
      <div id="contenido" tabIndex={-1} className={wide ? "flex flex-1 flex-col outline-none" : "mx-auto flex w-full max-w-6xl flex-1 flex-col px-4 pt-6 pb-16 outline-none sm:px-8"}>
        {children}
      </div>
      <Palette />
      <TabBar active={active} />
    </div>
  );
}

/** What waits on the owner across projects, and the page of the first project where something does. */
export function waitingOf(projects: ProjectRow[]): { count: number; href: string } | null {
  const first = projects.find((p) => p.data.te_toca.count > 0);
  if (!first) return null;
  return { count: projects.reduce((n, p) => n + p.data.te_toca.count, 0), href: `/p/${first.slug}#te-toca` };
}
