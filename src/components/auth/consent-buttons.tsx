"use client";

import { useState } from "react";
import { Button } from "@/components/ui/button";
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
        <Button variant="outline" disabled={pending !== null} onClick={() => decide(false)}>
          {pending === "deny" ? "Cancelando…" : "Cancelar"}
        </Button>
        <Button disabled={pending !== null} onClick={() => decide(true)}>
          {pending === "accept" ? "Conectando…" : "Permitir"}
        </Button>
      </div>
      {failed && <p className="text-sm text-destructive">No se pudo completar. Vuelve a conectar desde Claude.</p>}
    </div>
  );
}
