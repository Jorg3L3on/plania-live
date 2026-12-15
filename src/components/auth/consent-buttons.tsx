"use client";

import { useState } from "react";
import { authClient } from "@/lib/auth-client";

/** Accept or refuse; Better Auth answers with the client's redirect (code or access_denied). */
export function ConsentButtons() {
  const [pending, setPending] = useState<"accept" | "deny" | null>(null);
  const [failed, setFailed] = useState(false);

  async function decide(accept: boolean) {
    setPending(accept ? "accept" : "deny");
    setFailed(false);
    // oauthProviderClient() adds the signed oauth_query from this page's URL.
    const { data, error } = await authClient.oauth2.consent({ accept });
    if (error || !data?.url) {
      setPending(null);
      setFailed(true);
      return;
    }
    window.location.href = data.url;
  }

  return (
    <div className="flex flex-col items-center gap-3">
      <div className="flex gap-3">
        <button type="button" className="cor-btn secondary" disabled={pending !== null} onClick={() => decide(false)}>
          {pending === "deny" ? "Cancelando…" : "Cancelar"}
        </button>
        <button type="button" className="cor-btn primary" disabled={pending !== null} onClick={() => decide(true)}>
          {pending === "accept" ? "Conectando…" : "Permitir"}
        </button>
      </div>
      {failed && (
        <p role="alert" className="text-sm" style={{ color: "var(--cor-red)" }}>
          No se pudo completar. Vuelve a conectar desde Claude.
        </p>
      )}
    </div>
  );
}
