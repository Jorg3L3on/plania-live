"use client";

import { useEffect, useState, useSyncExternalStore } from "react";
import { promptInstall, useInstallPrompt } from "@/components/screen/app-runtime";
import { useHydrated } from "@/components/screen/seen";

// «Esta app» on Salud: install Light on this device and choose whether it may notify. Nothing here is stored
// beyond the push subscription the owner asks for (on the server) and the «Discreta / Con detalle» choice (in this
// browser only).

/** Plania's monogram as on the app icon, in the accent: the P is a path, so it looks the same in any font. */
export function PlaniaMark({ size = 24 }: { size?: number }) {
  return (
    <svg viewBox="0 0 100 100" width={size} height={size} aria-hidden className="sa-mark">
      <rect x="8" y="8" width="84" height="84" rx="24" fill="none" stroke="currentColor" strokeWidth="9" />
      <path fillRule="evenodd" fill="currentColor" d={P_PATH} />
    </svg>
  );
}

export const P_PATH =
  "M34 30H52.5C62 30 67.5 35.6 67.5 44S62 58 52.5 58H46.5V71H34ZM46.5 39.5V48.5H51.5C54.6 48.5 56 46.8 56 44S54.6 39.5 51.5 39.5Z";

// ---------------------------------------------------------------------------
// Install
// ---------------------------------------------------------------------------

const never = () => () => {};

function isStandalone(): boolean {
  return (
    window.matchMedia("(display-mode: standalone)").matches ||
    (navigator as Navigator & { standalone?: boolean }).standalone === true
  );
}

function isIos(): boolean {
  const ua = navigator.userAgent;
  return /iPhone|iPad|iPod/.test(ua) || (/Macintosh/.test(ua) && navigator.maxTouchPoints > 1);
}

/** «Lleva Light en el teléfono»: the browser's own install dialog, or on iOS the Share-sheet hint. Once Light runs
 * installed, the row says so. */
export function InstallCard() {
  const hydrated = useHydrated();
  const standalone = useSyncExternalStore(never, isStandalone, () => false);
  const ios = useSyncExternalStore(never, isIos, () => false);
  const { event, installed } = useInstallPrompt();
  const [said, setSaid] = useState<string | null>(null);

  if (!hydrated) return null;
  if (standalone || installed) {
    return (
      <div className="flex flex-col gap-1.5">
        <div className="sa-row">
          <span className="sa-row-text">Instalada en este dispositivo</span>
          <span className="sa-row-state lt-good">Sí</span>
        </div>
        {installed && !standalone && (
          <p className="lt-cap" role="status">
            Instalada. Ábrela desde el icono de Light.
          </p>
        )}
      </div>
    );
  }
  if (!event && !ios) return null;

  return (
    <div className="flex flex-col gap-2">
      <div className="sa-row">
        <span aria-hidden className="sa-install-icon">
          <PlaniaMark size={22} />
        </span>
        <span className="sa-row-text">
          Lleva Light en el teléfono
          <span className="sa-sub">Se abre como una app y el icono te avisa cuando algo te espera.</span>
        </span>
        {event && (
          <button
            type="button"
            className="lt-ctl"
            onClick={async () => {
              const outcome = await promptInstall();
              setSaid(outcome === "dismissed" ? "Sin instalar. Puedes volver a intentarlo más tarde." : null);
            }}
          >
            Instalar
          </button>
        )}
      </div>
      {event && said && (
        <span className="lt-cap" role="status">
          {said}
        </span>
      )}
      {!event && (
        <p className="lt-cap">
          En Safari: <b className="sa-strong">Compartir</b> <span aria-hidden>→</span>
          <span className="lt-sr">y luego</span> <b className="sa-strong">Añadir a pantalla de inicio</b>.
        </p>
      )}
    </div>
  );
}

// ---------------------------------------------------------------------------
// Push
// ---------------------------------------------------------------------------

type PushState =
  | { kind: "loading" }
  | { kind: "unsupported"; ios: boolean }
  | { kind: "unconfigured" }
  | { kind: "blocked" }
  | { kind: "off"; publicKey: string }
  | { kind: "on"; publicKey: string; endpoint: string };

const MODE_KEY = "light:push-discreet";

function readDiscreet(): boolean {
  try {
    return localStorage.getItem(MODE_KEY) !== "0";
  } catch {
    return true;
  }
}
function storeDiscreet(discreet: boolean) {
  try {
    localStorage.setItem(MODE_KEY, discreet ? "1" : "0");
  } catch {
    // Private mode: the choice lasts until the page closes.
  }
}

function pushSupported(): boolean {
  return "serviceWorker" in navigator && "PushManager" in window && "Notification" in window;
}

function base64UrlToBytes(b64: string): Uint8Array<ArrayBuffer> {
  const padded = (b64 + "=".repeat((4 - (b64.length % 4)) % 4)).replace(/-/g, "+").replace(/_/g, "/");
  const raw = atob(padded);
  const out = new Uint8Array(new ArrayBuffer(raw.length));
  for (let i = 0; i < raw.length; i++) out[i] = raw.charCodeAt(i);
  return out;
}

async function registration(): Promise<ServiceWorkerRegistration | null> {
  const existing = await navigator.serviceWorker.getRegistration("/");
  if (existing) return existing;
  // AppRuntime registers the worker in production only; ask for it here in case the load event hasn't come yet.
  if (process.env.NODE_ENV !== "production") return null;
  await navigator.serviceWorker.register("/sw.js", { scope: "/", updateViaCache: "none" });
  return navigator.serviceWorker.ready;
}

/** The error code of a failed answer, never anything from the request. */
async function errorCode(res: Response): Promise<string> {
  try {
    const body = (await res.json()) as { error?: unknown };
    if (typeof body.error === "string" && /^[a-z_]{1,40}$/.test(body.error)) return body.error;
  } catch {
    // Not JSON.
  }
  return `http_${res.status}`;
}

const ERROR_TEXT: Record<string, string> = {
  unauthorized: "La sesión ha caducado. Vuelve a entrar.",
  bad_origin: "La petición no salió de Light.",
  rate_limited: "Demasiados cambios seguidos. Prueba en un minuto.",
  no_worker: "Los avisos necesitan la versión publicada de Light (el service worker no se registra en desarrollo).",
  subscribe_failed: "El navegador no pudo crear la suscripción.",
};

async function saveSubscription(sub: PushSubscription, discreet: boolean): Promise<string | null> {
  const json = sub.toJSON();
  const res = await fetch("/api/push", {
    method: "POST",
    headers: { "content-type": "application/json" },
    credentials: "same-origin",
    body: JSON.stringify({ endpoint: sub.endpoint, keys: { p256dh: json.keys?.p256dh ?? "", auth: json.keys?.auth ?? "" }, discreet }),
  });
  return res.ok ? null : errorCode(res);
}

export function PushOptIn() {
  const [state, setState] = useState<PushState>({ kind: "loading" });
  const [discreet, setDiscreet] = useState(true);
  const [busy, setBusy] = useState(false);
  // What the switch is doing while it waits: «Activando…» or «Desactivando…».
  const [doing, setDoing] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      setDiscreet(readDiscreet());
      if (!pushSupported()) return setState({ kind: "unsupported", ios: isIos() });
      let publicKey: string;
      try {
        const res = await fetch("/api/push", { cache: "no-store", credentials: "same-origin" });
        if (res.status === 404) return !cancelled && setState({ kind: "unconfigured" });
        if (!res.ok) {
          if (!cancelled) setError(await errorCode(res));
          return !cancelled && setState({ kind: "unconfigured" });
        }
        publicKey = ((await res.json()) as { publicKey: string }).publicKey;
      } catch {
        return !cancelled && setState({ kind: "unconfigured" });
      }
      if (Notification.permission === "denied") return !cancelled && setState({ kind: "blocked" });
      const reg = await navigator.serviceWorker.getRegistration("/");
      const sub = await reg?.pushManager.getSubscription();
      if (cancelled) return;
      setState(sub && Notification.permission === "granted" ? { kind: "on", publicKey, endpoint: sub.endpoint } : { kind: "off", publicKey });
    })();
    return () => {
      cancelled = true;
    };
  }, []);

  async function enable(publicKey: string) {
    setBusy(true);
    setDoing("Activando…");
    setError(null);
    try {
      // Asked only here, on the owner's click.
      const permission = await Notification.requestPermission();
      if (permission === "denied") return setState({ kind: "blocked" });
      if (permission !== "granted") return;
      const reg = await registration();
      if (!reg) return setError("no_worker");
      let sub: PushSubscription;
      try {
        sub =
          (await reg.pushManager.getSubscription()) ??
          (await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: base64UrlToBytes(publicKey) }));
      } catch {
        return setError("subscribe_failed");
      }
      const failed = await saveSubscription(sub, discreet);
      if (failed) {
        await sub.unsubscribe().catch(() => undefined);
        return setError(failed);
      }
      setState({ kind: "on", publicKey, endpoint: sub.endpoint });
    } finally {
      setBusy(false);
      setDoing(null);
    }
  }

  async function disable(publicKey: string, endpoint: string) {
    setBusy(true);
    setDoing("Desactivando…");
    setError(null);
    try {
      const reg = await navigator.serviceWorker.getRegistration("/");
      const sub = await reg?.pushManager.getSubscription();
      await sub?.unsubscribe().catch(() => undefined);
      const res = await fetch("/api/push", {
        method: "DELETE",
        headers: { "content-type": "application/json" },
        credentials: "same-origin",
        body: JSON.stringify({ endpoint: sub?.endpoint ?? endpoint }),
      });
      if (!res.ok && res.status !== 404) setError(await errorCode(res));
      setState({ kind: "off", publicKey });
    } finally {
      setBusy(false);
      setDoing(null);
    }
  }

  async function choose(next: boolean) {
    if (next === discreet) return;
    const before = discreet;
    setDiscreet(next);
    storeDiscreet(next);
    setError(null);
    if (state.kind !== "on") return;
    setBusy(true);
    try {
      const reg = await navigator.serviceWorker.getRegistration("/");
      const sub = await reg?.pushManager.getSubscription();
      if (!sub) return setState({ kind: "off", publicKey: state.publicKey });
      const failed = await saveSubscription(sub, next);
      if (failed) {
        setDiscreet(before);
        storeDiscreet(before);
        setError(failed);
      }
    } finally {
      setBusy(false);
    }
  }

  const status: Record<PushState["kind"], { text: string; tone: string }> = {
    loading: { text: "Comprobando…", tone: "cor-state" },
    unsupported: { text: "No disponible", tone: "cor-state" },
    unconfigured: { text: "Sin configurar", tone: "cor-state" },
    blocked: { text: "Bloqueados", tone: "cor-state amber" },
    off: { text: "Apagados", tone: "cor-state" },
    on: { text: "Activados", tone: "cor-state ok" },
  };

  const switchable = state.kind === "off" || state.kind === "on";
  const on = state.kind === "on";

  return (
    <section className="flex flex-col gap-3" aria-labelledby="avisos-h">
      <div className="sa-row">
        <div className="sa-row-text">
          <h3 id="avisos-h" className="sa-row-title">
            Avisos en este dispositivo
          </h3>
          <span className="sa-sub">Un aviso cuando algo empieza a esperarte, nunca por actividad rutinaria.</span>
          <span className={`${status[state.kind].tone} sa-row-status`} role="status">
            {doing ?? status[state.kind].text}
          </span>
        </div>
        {switchable && (
          <button
            type="button"
            role="switch"
            aria-checked={on}
            aria-labelledby="avisos-h"
            className="sa-switch"
            disabled={busy}
            onClick={() => (state.kind === "off" ? enable(state.publicKey) : disable(state.publicKey, state.endpoint))}
          >
            <span aria-hidden className="sa-switch-knob" />
          </button>
        )}
      </div>

      {state.kind === "unsupported" && (
        <p className="lt-cap">
          {state.ios
            ? "En iPhone y iPad los avisos llegan solo con Light instalada en la pantalla de inicio. Instálala y ábrela desde el icono."
            : "Este navegador no admite avisos web."}
        </p>
      )}
      {state.kind === "unconfigured" && (
        <p className="lt-cap">
          Los avisos no están configurados en este despliegue (faltan las claves <span className="lt-code">VAPID_*</span>).
        </p>
      )}
      {state.kind === "blocked" && (
        <p className="lt-cap">
          Has bloqueado los avisos para Light en este navegador. Para activarlos, permítelos en los ajustes del sitio y vuelve aquí.
        </p>
      )}

      {switchable && (
        <>
          <div className="lt-seg sa-seg" role="group" aria-label="Qué dice el aviso">
            <button type="button" className="cor-tab" aria-pressed={discreet} disabled={busy} onClick={() => choose(true)}>
              Discreta
            </button>
            <button type="button" className="cor-tab" aria-pressed={!discreet} disabled={busy} onClick={() => choose(false)}>
              Con detalle
            </button>
          </div>
          <NotificationPreview discreet={discreet} />
          <p className="cor-cap">La notificación nunca lleva más que el título de lo que espera.</p>
        </>
      )}

      {error && (
        <p role="alert" className="lt-bad sa-error">
          {ERROR_TEXT[error] ?? "No se pudo guardar."} <span className="cor-cap">({error})</span>
        </p>
      )}
    </section>
  );
}

const PREVIEW = {
  discreet: { title: "Algo te espera", body: "Abre Light para verlo." },
  detail: { title: "Filmia te espera", body: "Responder: ¿Qué color?" },
};

/** What the lock screen will show, for the chosen mode. The detailed one is an example. */
function NotificationPreview({ discreet }: { discreet: boolean }) {
  const p = discreet ? PREVIEW.discreet : PREVIEW.detail;
  const label = discreet
    ? `Vista previa, aviso discreto: ${p.title}. ${p.body}`
    : `Vista previa, aviso con detalle (ejemplo): ${p.title}. ${p.body}`;
  return (
    <div role="img" aria-label={label} className="sa-notif" key={discreet ? "d" : "f"}>
      <span aria-hidden className="sa-notif-icon">
        <PlaniaMark size={18} />
      </span>
      <span className="flex min-w-0 flex-1 flex-col gap-0.5">
        <span className="flex justify-between gap-2.5">
          <span className="cor-cap">Plania Light</span>
          <span className="cor-cap">ahora</span>
        </span>
        <b className="font-semibold">{p.title}</b>
        <span className="lt-cap">{p.body}</span>
      </span>
    </div>
  );
}
