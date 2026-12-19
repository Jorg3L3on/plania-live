"use client";

import { useState } from "react";
import { authClient } from "@/lib/auth-client";

/** Refuse or accept, side by side; Better Auth answers with the client's redirect (code or access_denied). */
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
    <>
      <div className="lt-decide">
        <button type="button" className="cor-btn secondary lt-door-act" disabled={pending !== null} onClick={() => decide(false)}>
          {pending === "deny" ? "Denegando…" : "Denegar"}
        </button>
        <button type="button" className="cor-btn primary lt-door-act" disabled={pending !== null} onClick={() => decide(true)}>
          {pending === "accept" ? "Conectando…" : "Permitir"}
        </button>
      </div>
      {failed && (
        <p role="alert" className="lt-door-problem">
          No se pudo completar. Vuelve a conectar desde Claude.
        </p>
      )}
    </>
  );
}
