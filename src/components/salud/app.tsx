"use client";

import { useEffect, useId, useState, useSyncExternalStore } from "react";
import { promptInstall, useInstallPrompt } from "@/components/screen/app-runtime";
import { useHydrated } from "@/components/screen/seen";

// «Esta app» on Salud: install Light on this device and choose whether it may notify. Nothing here is stored
// beyond the push subscription the owner asks for (on the server) and the «Discreta / Con detalle» choice (in this
// browser only).

/** Plania's monogram as on the app icon: the P is a path, so it looks the same without Geist. */
export function PlaniaMark({ size = 24 }: { size?: number }) {
  const id = useId();
  return (
    <svg viewBox="0 0 100 100" width={size} height={size} aria-hidden>
      <defs>
        <linearGradient id={id} gradientUnits="userSpaceOnUse" x1="0" y1="0" x2="100" y2="100">
          <stop offset="0" stopColor="#a58bff" />
          <stop offset="1" stopColor="#7c5cff" />
        </linearGradient>
      </defs>
      <rect x="8" y="8" width="84" height="84" rx="24" fill="none" stroke={`url(#${id})`} strokeWidth="9" />
      <path fillRule="evenodd" fill={`url(#${id})`} d={P_PATH} />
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

/** «Lleva Light en el teléfono»: the browser's own install dialog, or on iOS the Share-sheet hint. */
export function InstallCard() {
  const hydrated = useHydrated();
  const standalone = useSyncExternalStore(never, isStandalone, () => false);
  const ios = useSyncExternalStore(never, isIos, () => false);
  const { event, installed } = useInstallPrompt();
  const [said, setSaid] = useState<string | null>(null);

  if (!hydrated || standalone) return null;
  if (installed) {
    return (
      <p className="cor-text text-[13px]" role="status">
        Instalada. Ábrela desde el icono de Light.
      </p>
    );
  }
  if (!event && !ios) return null;

  return (
    <div className="sa-install">
      <span aria-hidden className="sa-install-icon">
        <PlaniaMark size={28} />
      </span>
      <div className="flex min-w-0 flex-col gap-3">
        <p>
          <b className="font-semibold">Lleva Light en el teléfono</b>
          <br />
          <span className="cor-body text-[13px]">Se abre como una app y el icono te avisa cuando algo te espera.</span>
        </p>
        {event ? (
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              className="cor-btn primary"
              onClick={async () => {
                const outcome = await promptInstall();
                setSaid(outcome === "dismissed" ? "Sin instalar. Puedes volver a intentarlo más tarde." : null);
              }}
            >
              Instalar
            </button>
            {said && (
              <span className="cor-cap" role="status">
                {said}
              </span>
            )}
          </div>
        ) : (
          <p className="cor-body text-[13px]">
            En Safari: <b className="font-medium text-[var(--cor-text)]">Compartir</b> <span aria-hidden>→</span>
            <span className="lt-sr">y luego</span> <b className="font-medium text-[var(--cor-text)]">Añadir a pantalla de inicio</b>.
          </p>
        )}
      </div>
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
    }
  }

  async function disable(publicKey: string, endpoint: string) {
    setBusy(true);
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

  return (
    <section className="flex flex-col gap-3" aria-labelledby="avisos-h">
      <div className="lt-card-head">
        <h3 id="avisos-h" className="cor-label">
          Avisos en este dispositivo
        </h3>
        <span className={status[state.kind].tone} role="status">
          {status[state.kind].text}
        </span>
      </div>

      {state.kind === "unsupported" && (
        <p className="cor-text text-[13px]">
          {state.ios
            ? "En iPhone y iPad los avisos llegan solo con Light instalada en la pantalla de inicio. Instálala y ábrela desde el icono."
            : "Este navegador no admite avisos web."}
        </p>
      )}
      {state.kind === "unconfigured" && (
        <p className="cor-text text-[13px]">
          Los avisos no están configurados en este despliegue (faltan las claves <span className="lt-code">VAPID_*</span>).
        </p>
      )}
      {state.kind === "blocked" && (
        <p className="cor-text text-[13px]">
          Has bloqueado los avisos para Light en este navegador. Para activarlos, permítelos en los ajustes del sitio y vuelve aquí.
        </p>
      )}

      {(state.kind === "off" || state.kind === "on") && (
        <>
          <p className="cor-text text-[13px]">Un aviso cuando algo empieza a esperarte, nunca por actividad rutinaria.</p>
          <div className="flex flex-wrap gap-2" role="group" aria-label="Qué dice el aviso">
            <button type="button" className="lt-filter sa-choice" aria-pressed={discreet} disabled={busy} onClick={() => choose(true)}>
              Discreta
            </button>
            <button type="button" className="lt-filter sa-choice" aria-pressed={!discreet} disabled={busy} onClick={() => choose(false)}>
              Con detalle
            </button>
          </div>
          <NotificationPreview discreet={discreet} />
          <p className="cor-cap">La notificación nunca lleva más que el título de lo que espera.</p>
          <div className="flex flex-wrap items-center gap-2">
            {state.kind === "off" ? (
              <button type="button" className="cor-btn primary" disabled={busy} onClick={() => enable(state.publicKey)}>
                {busy ? "Activando…" : "Activar avisos"}
              </button>
            ) : (
              <button type="button" className="cor-btn secondary" disabled={busy} onClick={() => disable(state.publicKey, state.endpoint)}>
                {busy ? "Desactivando…" : "Desactivar"}
              </button>
            )}
          </div>
        </>
      )}

      {error && (
        <p role="alert" className="lt-bad text-[13px]">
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
    <div className="sa-notif-stage">
      <div role="img" aria-label={label} className="sa-notif" key={discreet ? "d" : "f"}>
        <span aria-hidden className="sa-notif-icon">
          <PlaniaMark size={22} />
        </span>
        <span className="flex min-w-0 flex-1 flex-col gap-0.5">
          <span className="flex justify-between gap-2.5">
            <span className="cor-cap">Plania Light</span>
            <span className="cor-cap">ahora</span>
          </span>
          <b className="font-semibold">{p.title}</b>
          <span className="cor-body text-[13px]">{p.body}</span>
        </span>
      </div>
    </div>
  );
}
