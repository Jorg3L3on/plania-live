import Link from "next/link";
import type { ReactNode } from "react";
import { cn } from "@/lib/utils";
import { DoorClock } from "./door-clock";

/**
 * The frame of the pages that stand outside the screen: sign-in, consent, no access, not found, the error page. The
 * glowing floor, the name in a pill top left, on the right a pill label (`label`) or the local clock (`clock`), one
 * glass card in the middle and a quiet footer line. `size` «wide» is the consent card (520px), «state» an empty or
 * error state (Estados); the default is the sign-in card (440px).
 */
export function Door({
  children,
  label,
  clock = false,
  home = false,
  size,
  foot = <span>Plania decide · Light solo mira</span>,
}: {
  children: ReactNode;
  label?: string;
  clock?: boolean;
  /** The name pill links to the screen (not on the sign-in and consent doors, where it would lead back here). */
  home?: boolean;
  size?: "wide" | "state";
  foot?: ReactNode;
}) {
  const name = (
    <>
      <span aria-hidden className="cor-agent still" />
      Plania <span>Light</span>
    </>
  );
  return (
    <div className="cor lt-doorway">
      <header className="lt-door-head">
        {home ? (
          <Link href="/" className="cor-head-name">
            {name}
          </Link>
        ) : (
          <span className="cor-head-name lt-door-name">{name}</span>
        )}
        {clock ? <DoorClock /> : label ? <span className="lt-ctl static">{label}</span> : null}
      </header>
      <main className="lt-door-main">
        <div className={cn("lt-glass lt-door lt-rise", size)}>{children}</div>
      </main>
      {foot && <footer className="lt-door-foot lt-cap">{foot}</footer>}
    </div>
  );
}

/**
 * An empty or error state inside a door or a screen (Estados): a mono label, a small line drawing or a large thin
 * numeral, the title, one or two sentences, and the one action where there is one.
 */
export function DoorState({
  label,
  art,
  title,
  children,
  action,
  heading = "h1",
}: {
  label: ReactNode;
  art?: ReactNode;
  title: ReactNode;
  children?: ReactNode;
  action?: ReactNode;
  heading?: "h1" | "h2";
}) {
  const H = heading;
  return (
    <>
      <span className="cor-label">{label}</span>
      {art}
      <H className="lt-state-title">{title}</H>
      {children}
      {action && <div className="lt-state-action">{action}</div>}
    </>
  );
}

/** The large thin numeral of a state («· · ·» on the 404). */
export function StateNumeral({ children }: { children: ReactNode }) {
  return (
    <p className="lt-state-numeral" aria-hidden>
      {children}
    </p>
  );
}

/** Waiting for Plania: a dotted orbit, a quiet ring and the accent dot on its way round. */
export function WaitingArt() {
  return (
    <svg className="lt-state-art" width="72" height="72" viewBox="0 0 72 72" fill="none" aria-hidden>
      <circle cx="36" cy="36" r="33" stroke="currentColor" strokeWidth="2" strokeDasharray="1 6" />
      <circle cx="36" cy="36" r="22" stroke="currentColor" strokeOpacity=".4" strokeWidth="4" />
      <g className="lt-orbit">
        <circle cx="36" cy="14" r="4" className="lt-state-dot" />
      </g>
    </svg>
  );
}

/** Another account: a padlock. */
export function LockArt() {
  return (
    <svg className="lt-state-art" width="72" height="72" viewBox="0 0 72 72" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden>
      <rect x="20" y="32" width="32" height="26" rx="8" />
      <path d="M27 32v-7a9 9 0 0 1 18 0v7" />
    </svg>
  );
}

/** A reading that failed: the orbit broken, its dot fallen out. */
export function BrokenArt() {
  return (
    <svg className="lt-state-art" width="72" height="72" viewBox="0 0 72 72" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden>
      <path d="M36 14a22 22 0 1 1-19.05 11" strokeOpacity=".4" strokeWidth="4" />
      <circle cx="18" cy="15" r="4" className="lt-state-dot bad" stroke="none" />
    </svg>
  );
}
