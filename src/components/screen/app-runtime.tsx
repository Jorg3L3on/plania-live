"use client";

import { usePathname } from "next/navigation";
import { useReportWebVitals } from "next/web-vitals";
import { useEffect, useLayoutEffect, useSyncExternalStore } from "react";
import { VITAL_NAMES, vitalRouteOf } from "@/lib/health-view";
import { applyTheme } from "@/lib/theme";

// The installed-app plumbing, mounted once in the root layout. Renders nothing.
// - Registers /sw.js after load, in production only (a worker caching dev chunks would fight HMR).
// - Reports web vitals to /api/vitals as route patterns, never URLs.
// - Keeps the browser's install prompt for Salud's install card (the event fires once, early, on any page).
// - Puts the theme back on <html> (React's dev remount clears what the head script set) and syncs theme-color.

// ---------------------------------------------------------------------------
// Install prompt store
// ---------------------------------------------------------------------------

/** Chrome's `beforeinstallprompt` event; not in the DOM typings. */
export type InstallPromptEvent = Event & {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: "accepted" | "dismissed" }>;
};

let installEvent: InstallPromptEvent | null = null;
let installed = false;
const listeners = new Set<() => void>();
const emit = () => {
  for (const l of listeners) l();
};

function subscribeInstall(l: () => void) {
  listeners.add(l);
  return () => listeners.delete(l);
}

/** The kept prompt (null when the browser offered none) and whether the app was just installed. */
export function useInstallPrompt(): { event: InstallPromptEvent | null; installed: boolean } {
  const event = useSyncExternalStore(subscribeInstall, () => installEvent, () => null);
  const done = useSyncExternalStore(subscribeInstall, () => installed, () => false);
  return { event, installed: done };
}

/** Shows the browser's own install dialog. The event can be used once. */
export async function promptInstall(): Promise<"accepted" | "dismissed" | "unavailable"> {
  const e = installEvent;
  if (!e) return "unavailable";
  installEvent = null;
  emit();
  await e.prompt();
  const { outcome } = await e.userChoice;
  return outcome;
}

// ---------------------------------------------------------------------------
// Web vitals
// ---------------------------------------------------------------------------

const METRICS = new Set<string>(VITAL_NAMES);
/** Fallback when a metric carries no navigation URL. Updated on every client navigation. */
let currentPath: string | null = null;

type VitalMetric = { name: string; value: number; navigationURL?: string };

// Module-level, so the reference never changes and nothing is reported twice.
function reportVital(metric: VitalMetric) {
  if (!METRICS.has(metric.name) || !Number.isFinite(metric.value)) return;
  let path = currentPath;
  if (metric.navigationURL) {
    try {
      const url = new URL(metric.navigationURL, window.location.origin);
      if (url.origin === window.location.origin) path = url.pathname;
    } catch {
      // Keep the current path.
    }
  }
  const route = vitalRouteOf(path);
  // The door only takes the owner's numbers, and at /login nobody is signed in yet: asking would just be refused.
  if (!route || route === "/login") return;
  const body = JSON.stringify({ metric: metric.name, value: Math.max(0, metric.value), route });
  fetch("/api/vitals", { method: "POST", headers: { "content-type": "application/json" }, body, keepalive: true, credentials: "same-origin" }).catch(
    () => undefined,
  );
}

export function AppRuntime() {
  const pathname = usePathname();

  useEffect(() => {
    currentPath = pathname;
  }, [pathname]);

  useReportWebVitals(reportVital);

  useLayoutEffect(() => {
    applyTheme();
  }, []);

  useEffect(() => {
    const onPrompt = (e: Event) => {
      // Keep it for the install card instead of the browser's own banner.
      e.preventDefault();
      installEvent = e as InstallPromptEvent;
      emit();
    };
    const onInstalled = () => {
      installEvent = null;
      installed = true;
      emit();
    };
    window.addEventListener("beforeinstallprompt", onPrompt);
    window.addEventListener("appinstalled", onInstalled);
    return () => {
      window.removeEventListener("beforeinstallprompt", onPrompt);
      window.removeEventListener("appinstalled", onInstalled);
    };
  }, []);

  useEffect(() => {
    if (process.env.NODE_ENV !== "production" || !("serviceWorker" in navigator)) return;
    const register = () => {
      navigator.serviceWorker.register("/sw.js", { scope: "/", updateViaCache: "none" }).catch(() => undefined);
    };
    if (document.readyState === "complete") {
      register();
      return;
    }
    window.addEventListener("load", register, { once: true });
    return () => window.removeEventListener("load", register);
  }, []);

  return null;
}
