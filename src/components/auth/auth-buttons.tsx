"use client";

import { useRouter } from "next/navigation";
import { useRef, useState, useSyncExternalStore } from "react";
import { authClient } from "@/lib/auth-client";

const noSubscribe = () => () => {};
const browserHasPasskeys = () => typeof window !== "undefined" && typeof window.PublicKeyCredential === "function";
/** True in a browser that can do WebAuthn; false during server render (so there is no hydration mismatch). */
export function usePasskeySupport(): boolean {
  return useSyncExternalStore(noSubscribe, browserHasPasskeys, () => false);
}
/** The same, but `null` during server render: the sign-in door keeps the passkey's place until it knows. */
function usePasskeyState(): boolean | null {
  return useSyncExternalStore(noSubscribe, browserHasPasskeys, () => null);
}

/** A key: the sign-in door's passkey button. */
function KeyIcon() {
  return (
    <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <circle cx="8" cy="15" r="4" />
      <path d="m11 12 8-8M16 7l3 3M14 9l2 2" />
    </svg>
  );
}

export function PasskeyIcon() {
  return (
    <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <circle cx="8" cy="8" r="4" />
      <path d="M2 21v-1a6 6 0 0 1 9-5.2" />
      <circle cx="17" cy="13" r="2.5" />
      <path d="M17 15.5V21l1.5-1.2M17 18.5h1.5" />
    </svg>
  );
}

type FetchError = { status: number; code?: string; retryAfter?: number } | null;

/** «Espera N min.» from the 429's retry-after (ours, or Better Auth's per-IP `x-retry-after`). */
function cooldownMinutes(seconds: number | null): number | null {
  if (!seconds || !Number.isFinite(seconds)) return null;
  return Math.max(1, Math.ceil(seconds / 60));
}

/** Reads the retry-after of a refused request so the form can say how long to wait. */
function captureRetryAfter(target: { current: number | null }) {
  return {
    onError(ctx: { response: Response }) {
      const raw = ctx.response.headers.get("retry-after") ?? ctx.response.headers.get("x-retry-after");
      target.current = raw ? Number(raw) : null;
    },
  };
}

type Problem = { kind: "credentials" } | { kind: "code" } | { kind: "expired" } | { kind: "passkey" } | { kind: "cooldown"; minutes: number | null } | { kind: "other" };

function ProblemText({ problem, passkeys }: { problem: Problem; passkeys: boolean }) {
  const text =
    problem.kind === "credentials" ? "Correo o contraseña incorrectos."
    : problem.kind === "code" ? "Código incorrecto."
    : problem.kind === "expired" ? "La verificación caducó. Vuelve a escribir la contraseña."
    : problem.kind === "passkey" ? "No se pudo entrar con la passkey."
    : problem.kind === "cooldown" ? (problem.minutes ? `Demasiados intentos. Espera ${problem.minutes} min.` : "Demasiados intentos. Espera unos minutos.")
    : "No se pudo entrar. Vuelve a intentarlo en un momento.";
  return (
    <p role="alert" className="lt-door-problem">
      {text}
      {problem.kind === "cooldown" && passkeys && <span> La passkey sigue disponible.</span>}
    </p>
  );
}

/**
 * Email and password, then (if the owner turned it on) a TOTP code or a backup code, in place; or a passkey.
 * During a Claude connection the page URL carries the signed OAuth request; `oauthProviderClient()` adds it to
 * each of these requests, and Better Auth answers the one that signs in with the next OAuth step
 * (`{ redirect: true, url }`), which the client follows. Otherwise the form goes to the screen.
 */
export function SignInForm() {
  const router = useRouter();
  const passkeyState = usePasskeyState();
  const passkeys = passkeyState === true;
  const [step, setStep] = useState<"password" | "code">("password");
  const [codeKind, setCodeKind] = useState<"totp" | "backup">("totp");
  const [pending, setPending] = useState<"password" | "code" | "passkey" | null>(null);
  const [problem, setProblem] = useState<Problem | null>(null);
  const retryAfter = useRef<number | null>(null);

  function finish(data: unknown) {
    // An OAuth hand-back is a redirect the client already follows; nothing to do here then.
    if (data && typeof data === "object" && "redirect" in data && data.redirect) return;
    router.replace("/");
    router.refresh();
  }

  function refused(error: FetchError, fallback: Problem): Problem {
    if (error?.status === 429) return { kind: "cooldown", minutes: cooldownMinutes(retryAfter.current ?? error.retryAfter ?? null) };
    return fallback;
  }

  // The passkey is only asked for when the owner presses its button. Asking on load (the autofill variant) opens
  // the system's passkey dialog unprompted in browsers and webviews without an autofill list for it.

  async function signInWithPassword(form: FormData) {
    setPending("password");
    setProblem(null);
    retryAfter.current = null;
    const { data, error } = await authClient.signIn.email(
      { email: String(form.get("email") ?? ""), password: String(form.get("password") ?? "") },
      captureRetryAfter(retryAfter),
    );
    if (error) {
      setPending(null);
      setProblem(refused(error as FetchError, error.status === 401 ? { kind: "credentials" } : { kind: "other" }));
      return;
    }
    if (data && "twoFactorRedirect" in data && data.twoFactorRedirect) {
      setPending(null);
      setCodeKind("totp");
      setStep("code");
      return;
    }
    finish(data);
  }

  async function verifyCode(form: FormData) {
    setPending("code");
    setProblem(null);
    retryAfter.current = null;
    const code = String(form.get("code") ?? "").trim();
    const fetchOptions = captureRetryAfter(retryAfter);
    const { data, error } =
      codeKind === "totp"
        ? await authClient.twoFactor.verifyTotp({ code, fetchOptions })
        : await authClient.twoFactor.verifyBackupCode({ code, fetchOptions });
    if (error) {
      setPending(null);
      const e = error as FetchError;
      if (e?.code === "INVALID_TWO_FACTOR_COOKIE" || e?.code === "TOO_MANY_ATTEMPTS_REQUEST_NEW_CODE") {
        setStep("password");
        setProblem({ kind: "expired" });
        return;
      }
      setProblem(refused(e, e?.status === 401 ? { kind: "code" } : { kind: "other" }));
      return;
    }
    finish(data);
  }

  async function signInWithPasskey() {
    setPending("passkey");
    setProblem(null);
    const { data, error } = await authClient.signIn.passkey();
    if (error) {
      setPending(null);
      // Closing the browser's dialog is not a failure worth a message.
      const cancelled = "code" in error && (error.code === "AUTH_CANCELLED" || error.code === "ERROR_CEREMONY_ABORTED");
      if (!cancelled) setProblem({ kind: "passkey" });
      return;
    }
    finish(data);
  }

  // Before hydration the button holds its place (disabled), so the form does not jump when it turns out to work; a
  // browser without WebAuthn drops it, and «Continuar» becomes the primary action.
  const passkeyButton = passkeyState !== false && (
    <>
      <button type="button" className="cor-btn primary lt-door-act" disabled={pending !== null || passkeyState === null} onClick={signInWithPasskey}>
        <KeyIcon />
        {pending === "passkey" ? "Esperando la passkey…" : "Entrar con passkey"}
      </button>
      <p className="lt-rule" aria-hidden>
        <span className="cor-label">o con contraseña</span>
      </p>
    </>
  );

  if (step === "code") {
    const totp = codeKind === "totp";
    return (
      <form
        className="lt-signin"
        onSubmit={(event) => {
          event.preventDefault();
          void verifyCode(new FormData(event.currentTarget));
        }}
      >
        <div className="lt-field">
          <label htmlFor="sign-in-code">
            {totp ? "Código de la app" : "Código de respaldo"}
          </label>
          {totp ? (
            <input
              key="totp"
              id="sign-in-code"
              name="code"
              className="cor-input code"
              inputMode="numeric"
              autoComplete="one-time-code"
              pattern="[0-9]{6}"
              maxLength={6}
              required
              autoFocus
            />
          ) : (
            <input key="backup" id="sign-in-code" name="code" className="cor-input code" autoComplete="off" spellCheck={false} required autoFocus />
          )}
          <p className="lt-cap lt-door-note">{totp ? "Seis cifras de tu app de autenticación." : "Cada código de respaldo sirve una sola vez."}</p>
        </div>
        {problem && <ProblemText problem={problem} passkeys={passkeys} />}
        <button type="submit" className="cor-btn primary lt-door-act" disabled={pending !== null}>
          {pending === "code" ? "Comprobando…" : "Entrar"}
        </button>
        <div className="lt-door-alts">
          <button
            type="button"
            className="cor-btn quiet small"
            onClick={() => {
              setCodeKind(totp ? "backup" : "totp");
              setProblem(null);
            }}
          >
            {totp ? "Usar un código de respaldo" : "Usar el código de la app"}
          </button>
          <button
            type="button"
            className="cor-btn quiet small"
            onClick={() => {
              setStep("password");
              setProblem(null);
            }}
          >
            Volver
          </button>
        </div>
      </form>
    );
  }

  return (
    <form
      className="lt-signin"
      onSubmit={(event) => {
        event.preventDefault();
        void signInWithPassword(new FormData(event.currentTarget));
      }}
    >
      {passkeyButton}
      <div className="lt-field">
        <label htmlFor="sign-in-email">Correo</label>
        <input id="sign-in-email" name="email" type="email" autoComplete="username" placeholder="tu@correo" required className="cor-input" />
      </div>
      <div className="lt-field">
        <label htmlFor="sign-in-password">Contraseña</label>
        <input id="sign-in-password" name="password" type="password" autoComplete="current-password" required className="cor-input" />
      </div>
      {problem && <ProblemText problem={problem} passkeys={passkeys} />}
      <button type="submit" className={passkeyState === false ? "cor-btn primary lt-door-act" : "cor-btn secondary lt-door-act"} disabled={pending !== null}>
        {pending === "password" ? "Entrando…" : "Continuar"}
      </button>
      <p className="lt-cap lt-door-note">Si tienes dos factores activos, después te pedirá el código de 6 dígitos.</p>
    </form>
  );
}
