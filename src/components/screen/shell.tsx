import Link from "next/link";
import type { ReactNode } from "react";
import type { ProjectRow, PulseRow } from "@/server/screen-data";
import { SignOutButton } from "@/components/auth/sign-out-button";
import { sortByAttention } from "@/lib/insight";
import { LivePulse } from "./live-pulse";
import { Palette, PaletteButton } from "./palette";
import { StaleBanner, SyncStatus } from "./sync-status";
import { TabBar } from "./tab-bar";
import { ThemeSwitch } from "./theme-switch";

export type Place = "corriente" | "ideas" | "salud";

const PLACES: { place: Place; href: string; label: string }[] = [
  { place: "corriente", href: "/", label: "Corriente" },
  { place: "ideas", href: "/ideas", label: "Ideas" },
  { place: "salud", href: "/salud", label: "Salud" },
];

/**
 * Light's frame: floating glass pills over the glowing floor. On the left the name and the places (a segmented pill),
 * on the right search, the sync light, what waits on the owner in amber, the theme and «Salir»; on a phone the places
 * move to a tab bar at the thumb. `wide` pages run edge to edge; the rest keep a reading width. Without `pulse` it is
 * the frame alone: what a page shows while its data loads.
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
        <div className="cor-head-left">
          <Link href="/" className="cor-head-name">
            <span aria-hidden className="cor-agent still" />
            Plania <span>Light</span>
          </Link>
          <nav className="lt-seg" aria-label="Plania Light">
            {PLACES.map((p) => (
              <Link key={p.place} href={p.href} className="cor-tab" aria-current={active === p.place ? "page" : undefined}>
                {p.label}
              </Link>
            ))}
          </nav>
        </div>
        <div className="cor-head-right">
          <PaletteButton />
          {pulse && <SyncStatus lastSyncAt={pulse.syncAt} dueAt={pulse.dueAt} />}
          {waiting && waiting.count > 0 && (
            <Link href={waiting.href} className="lt-ctl amber" aria-label={waiting.count === 1 ? "1 te espera" : `${waiting.count} te esperan`}>
              <span aria-hidden className="cor-you" />
              <span aria-hidden>
                {waiting.count}
                <span className="lt-wide">{waiting.count === 1 ? " te espera" : " te esperan"}</span>
              </span>
            </Link>
          )}
          <ThemeSwitch />
          {pulse !== undefined && (
            <span className="lt-signout">
              <SignOutButton />
            </span>
          )}
        </div>
      </header>
      {pulse && <StaleBanner lastSyncAt={pulse.syncAt} dueAt={pulse.dueAt} />}
      {pulse && <LivePulse syncAt={pulse.syncAt} dueAt={pulse.dueAt} waiting={pulse.waiting} rev={`${pulse.dataAt ?? 0}.${pulse.waiting}.${pulse.ideasAt ?? 0}`} />}
      <div id="contenido" tabIndex={-1} className={wide ? "flex flex-1 flex-col outline-none" : "mx-auto flex w-full max-w-6xl flex-1 flex-col px-4 pt-6 pb-16 outline-none sm:px-8"}>
        {children}
      </div>
      <Palette />
      <TabBar active={active} />
    </div>
  );
}

/** What waits on the owner across projects, and the page of the project the «Te toca» card shows first. */
export function waitingOf(projects: ProjectRow[]): { count: number; href: string } | null {
  const first = sortByAttention(projects).find((p) => p.data.te_toca.count > 0);
  if (!first) return null;
  return { count: projects.reduce((n, p) => n + p.data.te_toca.count, 0), href: `/p/${first.slug}#te-toca` };
}
