"use client";

import { useRouter } from "next/navigation";
import { useState, type ReactNode } from "react";
import { revokeClientAction, signOutOthersAction } from "@/app/actions/security";
import { PasskeyIcon, usePasskeySupport } from "@/components/auth/auth-buttons";
import { LocalTime, RelativeTime } from "@/components/screen/local-time";
import { authClient } from "@/lib/auth-client";

// Props cross from the server page as plain data: dates are ISO strings. `securityPanelsProps()` in
// `src/server/security.ts` builds them from `getSecurity()`.
export type PasskeyRow = { id: string; name: string | null; createdAt: string | null };
export type SessionRow = { id: string; current: boolean; device: string; createdAt: string; lastSeenAt: string; expiresAt: string };
export type ClientRow = {
  clientId: string;
  name: string | null;
  kind: "cimd" | "registered";
  createdAt: string | null;
  lastUsedAt: string | null;
  connected: boolean;
};
export type PasskeyPanelProps = { passkeys: PasskeyRow[]; available: boolean };
export type TwoFactorPanelProps = { enabled: boolean };
export type SessionsPanelProps = { sessions: SessionRow[] };
export type ClientsPanelProps = { clients: ClientRow[] };
export type SecurityPanelsProps = {
  passkey: PasskeyPanelProps;
  twoFactor: TwoFactorPanelProps;
  sessions: SessionsPanelProps;
  clients: ClientsPanelProps;
};

type ClientError = { status?: number; code?: string } | null | undefined;

function Panel({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section className="flex flex-col gap-3">
      <h3 className="cor-label">{title}</h3>
      {children}
    </section>
  );
}

function ErrorText({ children }: { children: ReactNode }) {
  return (
    <p role="alert" className="text-sm" style={{ color: "var(--cor-red)" }}>
      {children}
    </p>
  );
}

function CopyButton({ text, label = "Copiar" }: { text: string; label?: string }) {
  const [copied, setCopied] = useState(false);
  return (
    <button
      type="button"
      className="cor-btn secondary small"
      onClick={async () => {
        try {
          await navigator.clipboard.writeText(text);
          setCopied(true);
          setTimeout(() => setCopied(false), 2000);
        } catch {
          setCopied(false);
        }
      }}
    >
      {copied ? "Copiado" : label}
    </button>
  );
}

/** Inline «¿Seguro?» step instead of `window.confirm`. */
function ConfirmRow({
  question,
  action,
  pending,
  onConfirm,
  onCancel,
}: {
  question: string;
  action: string;
  pending: boolean;
  onConfirm: () => void;
  onCancel: () => void;
}) {
  return (
    <div className="flex flex-wrap items-center justify-end gap-2">
      <span className="cor-text">{question}</span>
      <button type="button" className="cor-btn amber small" disabled={pending} onClick={onConfirm}>
        {pending ? "Un momento…" : action}
      </button>
      <button type="button" className="cor-btn quiet small" disabled={pending} onClick={onCancel}>
        Cancelar
      </button>
    </div>
  );
}

// ---------------------------------------------------------------------------
// Passkeys
// ---------------------------------------------------------------------------

function passkeyAddError(error: ClientError): string | null {
  if (error?.code === "AUTH_CANCELLED" || error?.code === "ERROR_CEREMONY_ABORTED" || error?.code === "REGISTRATION_CANCELLED") return null;
  if (error?.code === "SESSION_NOT_FRESH") return "Por seguridad, sal y vuelve a entrar antes de añadir una passkey.";
  if (error?.code === "ERROR_AUTHENTICATOR_PREVIOUSLY_REGISTERED" || error?.code === "PREVIOUSLY_REGISTERED") return "Esa passkey ya está añadida.";
  return "No se pudo añadir la passkey.";
}

export function PasskeyPanel({ passkeys, available }: PasskeyPanelProps) {
  const router = useRouter();
  const browserSupport = usePasskeySupport();
  const [naming, setNaming] = useState(false);
  const [confirming, setConfirming] = useState<string | null>(null);
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const canAdd = available && browserSupport;

  async function add(form: FormData) {
    setPending(true);
    setError(null);
    const name = String(form.get("name") ?? "").trim().slice(0, 60);
    const { error: failed } = await authClient.passkey.addPasskey(name ? { name } : {});
    setPending(false);
    if (failed) {
      setError(passkeyAddError(failed as ClientError));
      return;
    }
    setNaming(false);
    router.refresh();
  }

  async function remove(id: string) {
    setPending(true);
    setError(null);
    const { error: failed } = await authClient.passkey.deletePasskey({ id });
    setPending(false);
    if (failed) {
      setError("No se pudo quitar la passkey.");
      return;
    }
    setConfirming(null);
    router.refresh();
  }

  return (
    <Panel title="Passkeys">
      {passkeys.length === 0 ? (
        <p className="cor-text cor-muted">Ninguna passkey. Con una, entras sin contraseña.</p>
      ) : (
        <ul className="cor-list">
          {passkeys.map((p) => (
            <li key={p.id} className="flex flex-wrap items-center justify-between gap-2 py-2">
              <div className="flex min-w-0 flex-col">
                <span className="cor-text cor-ellipsis">{p.name || "Passkey sin nombre"}</span>
                {p.createdAt && (
                  <span className="cor-cap">
                    Añadida <LocalTime iso={p.createdAt} withDate />
                  </span>
                )}
              </div>
              {confirming === p.id ? (
                <ConfirmRow
                  question="¿Quitar esta passkey?"
                  action="Quitar"
                  pending={pending}
                  onConfirm={() => remove(p.id)}
                  onCancel={() => setConfirming(null)}
                />
              ) : (
                <button type="button" className="cor-btn quiet small" disabled={pending} onClick={() => setConfirming(p.id)}>
                  Quitar
                </button>
              )}
            </li>
          ))}
        </ul>
      )}

      {!available && <p className="cor-cap">Las passkeys necesitan que Light se sirva por https.</p>}
      {available && !browserSupport && <p className="cor-cap">Este navegador no admite passkeys.</p>}

      {canAdd &&
        (naming ? (
          <form
            className="flex flex-wrap items-end gap-2"
            onSubmit={(event) => {
              event.preventDefault();
              void add(new FormData(event.currentTarget));
            }}
          >
            <div className="flex min-w-48 flex-1 flex-col gap-1.5">
              <label className="cor-label" htmlFor="passkey-name">
                Nombre
              </label>
              <input id="passkey-name" name="name" className="cor-input w-full" maxLength={60} placeholder="Por ejemplo, iPhone" autoFocus />
            </div>
            <button type="submit" className="cor-btn primary small" disabled={pending}>
              {pending ? "Esperando la passkey…" : "Crear passkey"}
            </button>
            <button type="button" className="cor-btn quiet small" disabled={pending} onClick={() => setNaming(false)}>
              Cancelar
            </button>
          </form>
        ) : (
          <div>
            <button type="button" className="cor-btn secondary small" onClick={() => setNaming(true)}>
              <PasskeyIcon />
              Añadir passkey
            </button>
          </div>
        ))}
      {error && <ErrorText>{error}</ErrorText>}
    </Panel>
  );
}

// ---------------------------------------------------------------------------
// TOTP
// ---------------------------------------------------------------------------

type TwoFactorStage =
  | { step: "idle" }
  | { step: "password"; mode: "enable" | "disable" }
  | { step: "verify"; uri: string; secret: string; backupCodes: string[] }
  | { step: "codes"; backupCodes: string[] };

function secretFromUri(uri: string): string {
  try {
    return new URL(uri).searchParams.get("secret") ?? "";
  } catch {
    return "";
  }
}

export function TwoFactorPanel({ enabled }: TwoFactorPanelProps) {
  const router = useRouter();
  const [stage, setStage] = useState<TwoFactorStage>({ step: "idle" });
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const reset = () => {
    setStage({ step: "idle" });
    setError(null);
  };

  async function submitPassword(mode: "enable" | "disable", form: FormData) {
    setPending(true);
    setError(null);
    const password = String(form.get("password") ?? "");
    if (mode === "enable") {
      const { data, error: failed } = await authClient.twoFactor.enable({ password });
      setPending(false);
      if (failed || !data || !("totpURI" in data) || !data.totpURI) {
        setError((failed as ClientError)?.code === "INVALID_PASSWORD" ? "Contraseña incorrecta." : "No se pudo activar.");
        return;
      }
      setStage({ step: "verify", uri: data.totpURI, secret: secretFromUri(data.totpURI), backupCodes: data.backupCodes ?? [] });
      return;
    }
    const { error: failed } = await authClient.twoFactor.disable({ password });
    setPending(false);
    if (failed) {
      setError((failed as ClientError)?.code === "INVALID_PASSWORD" ? "Contraseña incorrecta." : "No se pudo desactivar.");
      return;
    }
    reset();
    router.refresh();
  }

  async function verify(form: FormData, backupCodes: string[]) {
    setPending(true);
    setError(null);
    const { error: failed } = await authClient.twoFactor.verifyTotp({ code: String(form.get("code") ?? "").trim() });
    setPending(false);
    if (failed) {
      setError((failed as ClientError)?.status === 429 ? "Demasiados intentos. Espera un momento." : "Código incorrecto.");
      return;
    }
    setStage({ step: "codes", backupCodes });
    router.refresh();
  }

  let body: ReactNode;
  if (stage.step === "password") {
    body = (
      <form
        className="flex flex-wrap items-end gap-2"
        onSubmit={(event) => {
          event.preventDefault();
          void submitPassword(stage.mode, new FormData(event.currentTarget));
        }}
      >
        <div className="flex min-w-48 flex-1 flex-col gap-1.5">
          <label className="cor-label" htmlFor="two-factor-password">
            Contraseña
          </label>
          <input id="two-factor-password" name="password" type="password" autoComplete="current-password" className="cor-input w-full" required autoFocus />
        </div>
        <button type="submit" className="cor-btn primary small" disabled={pending}>
          {pending ? "Comprobando…" : stage.mode === "enable" ? "Continuar" : "Desactivar"}
        </button>
        <button type="button" className="cor-btn quiet small" disabled={pending} onClick={reset}>
          Cancelar
        </button>
      </form>
    );
  } else if (stage.step === "verify") {
    body = (
      <div className="flex flex-col gap-3">
        <p className="cor-text">Añade esta clave a tu app de autenticación (escríbela o pega el enlace) y escribe el código que muestre.</p>
        <div className="flex flex-col gap-1.5">
          <span className="cor-label">Clave</span>
          <div className="flex flex-wrap items-center gap-2">
            <code className="cor-key break-all">{stage.secret}</code>
            <CopyButton text={stage.secret} />
          </div>
        </div>
        <div className="flex flex-col gap-1.5">
          <label className="cor-label" htmlFor="two-factor-uri">
            Enlace otpauth
          </label>
          <div className="flex flex-wrap items-center gap-2">
            <input id="two-factor-uri" className="cor-input min-w-0 flex-1" readOnly value={stage.uri} onFocus={(e) => e.currentTarget.select()} />
            <CopyButton text={stage.uri} />
          </div>
        </div>
        <form
          className="flex flex-wrap items-end gap-2"
          onSubmit={(event) => {
            event.preventDefault();
            void verify(new FormData(event.currentTarget), stage.backupCodes);
          }}
        >
          <div className="flex flex-col gap-1.5">
            <label className="cor-label" htmlFor="two-factor-code">
              Código
            </label>
            <input
              id="two-factor-code"
              name="code"
              className="cor-input w-40 tracking-widest"
              inputMode="numeric"
              autoComplete="one-time-code"
              pattern="[0-9]{6}"
              maxLength={6}
              required
            />
          </div>
          <button type="submit" className="cor-btn primary small" disabled={pending}>
            {pending ? "Comprobando…" : "Activar"}
          </button>
          <button type="button" className="cor-btn quiet small" disabled={pending} onClick={reset}>
            Cancelar
          </button>
        </form>
      </div>
    );
  } else if (stage.step === "codes") {
    body = (
      <div className="flex flex-col gap-3">
        <p className="cor-text">
          Activado. Guarda estos códigos de respaldo: cada uno sirve una vez si no tienes la app a mano. No se vuelven a mostrar.
        </p>
        <ul className="grid grid-cols-2 gap-x-6 gap-y-1">
          {stage.backupCodes.map((code) => (
            <li key={code} className="cor-key">
              {code}
            </li>
          ))}
        </ul>
        <div className="flex flex-wrap gap-2">
          <CopyButton text={stage.backupCodes.join("\n")} />
          <button type="button" className="cor-btn primary small" onClick={reset}>
            Listo
          </button>
        </div>
      </div>
    );
  } else {
    body = (
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="cor-text">
          {enabled ? "Activado: después de la contraseña, Light pide el código de tu app." : "Desactivado. Con él, la contraseña sola no basta para entrar."}
        </p>
        <button
          type="button"
          className="cor-btn secondary small"
          onClick={() => {
            setError(null);
            setStage({ step: "password", mode: enabled ? "disable" : "enable" });
          }}
        >
          {enabled ? "Desactivar" : "Activar"}
        </button>
      </div>
    );
  }

  return (
    <Panel title="Código de un solo uso">
      {body}
      {error && <ErrorText>{error}</ErrorText>}
    </Panel>
  );
}

// ---------------------------------------------------------------------------
// Sessions
// ---------------------------------------------------------------------------

export function SessionsPanel({ sessions }: SessionsPanelProps) {
  const router = useRouter();
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [done, setDone] = useState(false);

  async function signOutOthers() {
    setPending(true);
    setError(null);
    const result = await signOutOthersAction();
    setPending(false);
    if (result.status === "error") {
      setError(result.message);
      return;
    }
    setDone(true);
    router.refresh();
  }

  return (
    <Panel title="Sesiones">
      <ul className="cor-list">
        {sessions.map((s) => (
          <li key={s.id} className="flex flex-wrap items-center justify-between gap-2 py-2">
            <div className="flex min-w-0 items-center gap-2">
              <span className="cor-text cor-ellipsis">{s.device}</span>
              {s.current && <span className="cor-state ok">esta sesión</span>}
            </div>
            <span className="cor-cap">
              Última vez <RelativeTime iso={s.lastSeenAt} />
            </span>
          </li>
        ))}
      </ul>
      <div className="flex flex-wrap items-center gap-3">
        <button type="button" className="cor-btn secondary small" disabled={pending || sessions.length <= 1} onClick={signOutOthers}>
          {pending ? "Cerrando…" : "Cerrar las demás"}
        </button>
        {done && <span className="cor-cap">Cerradas. Un dispositivo puede tardar hasta 5 min en notarlo.</span>}
      </div>
      {error && <ErrorText>{error}</ErrorText>}
    </Panel>
  );
}

// ---------------------------------------------------------------------------
// Claude clients
// ---------------------------------------------------------------------------

const KIND_WORDS: Record<ClientRow["kind"], string> = {
  cimd: "por documento de metadatos",
  registered: "registrado",
};

export function ClientsPanel({ clients }: ClientsPanelProps) {
  const router = useRouter();
  const [confirming, setConfirming] = useState<string | null>(null);
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function revoke(clientId: string) {
    setPending(true);
    setError(null);
    const form = new FormData();
    form.set("clientId", clientId);
    const result = await revokeClientAction(form);
    setPending(false);
    if (result.status === "error") {
      setError(result.message);
      return;
    }
    setConfirming(null);
    router.refresh();
  }

  return (
    <Panel title="Clientes conectados">
      {clients.length === 0 ? (
        <p className="cor-text cor-muted">Ningún cliente conectado.</p>
      ) : (
        <ul className="cor-list">
          {clients.map((c) => (
            <li key={c.clientId} className="flex flex-wrap items-center justify-between gap-2 py-2">
              <div className="flex min-w-0 flex-col">
                <span className="cor-text cor-ellipsis">{c.name || "Cliente sin nombre"}</span>
                <span className="cor-cap">
                  {KIND_WORDS[c.kind]}
                  {" · "}
                  {c.lastUsedAt ? (
                    <>
                      usado <RelativeTime iso={c.lastUsedAt} />
                    </>
                  ) : (
                    "sin uso"
                  )}
                  {!c.connected && " · sin permiso vigente"}
                </span>
              </div>
              {confirming === c.clientId ? (
                <ConfirmRow
                  question="¿Revocar este cliente?"
                  action="Revocar"
                  pending={pending}
                  onConfirm={() => revoke(c.clientId)}
                  onCancel={() => setConfirming(null)}
                />
              ) : (
                <button type="button" className="cor-btn quiet small" disabled={pending} onClick={() => setConfirming(c.clientId)}>
                  Revocar
                </button>
              )}
            </li>
          ))}
        </ul>
      )}
      {error && <ErrorText>{error}</ErrorText>}
    </Panel>
  );
}
