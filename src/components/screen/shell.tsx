import Link from "next/link";
import type { ReactNode } from "react";
import type { ProjectRow } from "@/server/screen-data";
import { SignOutButton } from "@/components/auth/auth-buttons";
import { SyncStatus } from "./sync-status";

/**
 * Plania's Compañía frame: the global header (the name, the places, the live light, what waits on the owner in
 * amber) over a near-black floor. `wide` pages (the stream) run edge to edge; the rest keep a reading width.
 */
export function Shell({
  children,
  active,
  lastSyncAt,
  waiting,
  wide = false,
}: {
  children: ReactNode;
  active?: "corriente" | "ideas" | "uso";
  /** When given, the header shows how fresh Plania's last snapshot is. */
  lastSyncAt?: string | null;
  /** Things waiting on the owner across projects, and where the first one is. */
  waiting?: { count: number; href: string } | null;
  wide?: boolean;
}) {
  return (
    <div className="cor">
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
          <Link href="/uso" className="cor-tab" aria-current={active === "uso" ? "page" : undefined}>
            Uso
          </Link>
        </nav>
        <div className="cor-head-right">
          {lastSyncAt !== undefined && <SyncStatus lastSyncAt={lastSyncAt} />}
          {waiting && waiting.count > 0 && (
            <Link href={waiting.href} className="cor-btn amber">
              <span aria-hidden className="cor-you flat" />
              {waiting.count === 1 ? "1 te espera" : `${waiting.count} te esperan`}
            </Link>
          )}
          <SignOutButton variant="quiet" />
        </div>
      </header>
      {wide ? children : <div className="mx-auto flex w-full max-w-6xl flex-1 flex-col px-4 pt-6 pb-16 sm:px-8">{children}</div>}
    </div>
  );
}

/** What waits on the owner across projects, and the page of the first project where something does. */
export function waitingOf(projects: ProjectRow[]): { count: number; href: string } | null {
  const first = projects.find((p) => p.data.te_toca.count > 0);
  if (!first) return null;
  return { count: projects.reduce((n, p) => n + p.data.te_toca.count, 0), href: `/p/${first.slug}#te-toca` };
}
