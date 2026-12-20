"use client";

import { usePathname, useRouter } from "next/navigation";
import { useEffect, useRef } from "react";
import { freshness } from "@/lib/freshness";
import { useNow } from "./clock";
import { IDEA_LEFT_EVENT, getPulse, setPulse, usePulse } from "./pulse-store";

/** How often the tab asks: normally, right after leaving an idea, and while Plania local is silent. */
export const PULSE_MS = { normal: 20_000, eager: 5_000, stale: 60_000 } as const;
const EAGER_FOR_MS = 90_000;

type Pulse = { sync: number | null; ok: boolean; due: number | null; data: number | null; waiting: number; ideas: number | null };
const revOf = (p: Pick<Pulse, "data" | "waiting" | "ideas">) => `${p.data ?? 0}.${p.waiting}.${p.ideas ?? 0}`;

const ICON = "/icons/icon.svg";
const ICON_WAITING = "/icons/icon-waiting.svg";

/**
 * Keeps the open tab current without re-rendering it on a timer: it polls /api/pulse (a few bytes, 304 when nothing
 * moved) and only asks the server for the page again when a snapshot with changes or an idea has landed. A heartbeat
 * only moves the clock. Nothing runs while the tab is hidden or the device is offline. It also owns what shows
 * outside the page: «(1)» in the tab title, the amber dot on the icon, the installed app's badge.
 */
export function LivePulse({ syncAt, dueAt, rev, waiting }: { syncAt: number | null; dueAt: number | null; rev: string; waiting: number }) {
  const router = useRouter();
  const pathname = usePathname();
  const pulse = usePulse();
  const now = useNow(15_000);
  const shown = useRef(rev);
  const eagerUntil = useRef(0);

  // What the server just rendered is the baseline: a pulse that differs from it means the page is behind.
  useEffect(() => {
    shown.current = rev;
    const p = getPulse();
    // The newer of the two snapshots wins, and its promise with it.
    const newer = (syncAt ?? 0) >= (p.sync ?? 0);
    setPulse({ sync: newer ? syncAt : p.sync, due: newer ? dueAt : p.due, waiting });
  }, [rev, syncAt, dueAt, waiting]);

  useEffect(() => {
    let etag: string | null = null;
    let timer = 0;
    let stopped = false;

    const delay = () => {
      if (Date.now() < eagerUntil.current) return PULSE_MS.eager;
      const { sync, due } = getPulse();
      return freshness(sync, Date.now(), due).kind === "fresh" ? PULSE_MS.normal : PULSE_MS.stale;
    };
    const schedule = () => {
      window.clearTimeout(timer);
      if (!stopped) timer = window.setTimeout(poll, delay());
    };
    async function poll() {
      if (document.visibilityState !== "visible" || !navigator.onLine) return schedule();
      try {
        const res = await fetch("/api/pulse", { cache: "no-store", headers: etag ? { "if-none-match": etag } : undefined });
        if (res.status === 401) return router.replace("/login");
        if (res.ok) {
          etag = res.headers.get("etag");
          const next = (await res.json()) as Pulse;
          const changed = revOf(next) !== shown.current;
          setPulse({ sync: next.sync, due: next.due, waiting: next.waiting, beat: getPulse().beat + (changed ? 1 : 0) });
          if (changed) {
            shown.current = revOf(next);
            router.refresh();
          }
        }
      } catch {
        // A failed poll is just a missed beat; the next one tries again.
      }
      schedule();
    }
    const wake = () => {
      document.documentElement.toggleAttribute("data-hidden", document.visibilityState !== "visible");
      if (document.visibilityState === "visible") void poll();
    };
    const eager = () => {
      eagerUntil.current = Date.now() + EAGER_FOR_MS;
      schedule();
    };

    schedule();
    document.addEventListener("visibilitychange", wake);
    window.addEventListener("online", wake);
    window.addEventListener(IDEA_LEFT_EVENT, eager);
    return () => {
      stopped = true;
      window.clearTimeout(timer);
      document.removeEventListener("visibilitychange", wake);
      window.removeEventListener("online", wake);
      window.removeEventListener(IDEA_LEFT_EVENT, eager);
    };
  }, [router]);

  // The page loses its colour while the photo is old (see .lt-dim).
  const stale = now !== null && pulse.sync !== null && freshness(pulse.sync, now, pulse.due).kind === "stale";
  useEffect(() => {
    document.documentElement.toggleAttribute("data-stale", stale);
    return () => document.documentElement.removeAttribute("data-stale");
  }, [stale]);

  // Outside the page: the count in the title, the dot on the icon, the installed app's badge.
  const count = pulse.waiting;
  useEffect(() => {
    const apply = () => {
      const bare = document.title.replace(/^\(\d+\)\s/, "");
      const want = count > 0 ? `(${count}) ${bare}` : bare;
      if (document.title !== want) document.title = want;
      const icon = document.querySelector<HTMLLinkElement>('link[rel="icon"]');
      const href = count > 0 ? ICON_WAITING : ICON;
      if (icon && icon.getAttribute("href") !== href) icon.setAttribute("href", href);
    };
    apply();
    // Next writes the title again on every navigation; put the count back when it does.
    const head = new MutationObserver(apply);
    head.observe(document.head, { childList: true, subtree: true, characterData: true });
    const nav = navigator as Navigator & { setAppBadge?: (n: number) => Promise<void>; clearAppBadge?: () => Promise<void> };
    if (count > 0) nav.setAppBadge?.(count).catch(() => {});
    else nav.clearAppBadge?.().catch(() => {});
    return () => head.disconnect();
  }, [count, pathname]);

  return (
    <span className="lt-sr" role="status" aria-live="polite">
      {count === 0 ? "Nada te espera." : count === 1 ? "Una cosa te espera." : `${count} cosas te esperan.`}
    </span>
  );
}
