"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";

/**
 * «Salir», on every screen. A plain request to the auth door rather than the auth client: the client (with its
 * passkey and two-factor parts) is only loaded where the owner signs in or manages access. «pill» is the glass pill of
 * the doors (no access).
 */
export function SignOutButton({ variant = "ghost" }: { variant?: "ghost" | "outline" | "quiet" | "pill" }) {
  const router = useRouter();
  const [pending, setPending] = useState(false);
  return (
    <button
      type="button"
      className={variant === "pill" ? "lt-ctl" : variant === "outline" ? "cor-btn secondary small" : "cor-btn quiet small"}
      disabled={pending}
      onClick={async () => {
        setPending(true);
        try {
          await fetch("/api/auth/sign-out", { method: "POST", headers: { "content-type": "application/json" }, body: "{}", credentials: "same-origin" });
        } catch {
          // Offline: the session cookie stays until the request can be made; the door below still asks again.
        }
        // The service worker drops the cached shell too.
        navigator.serviceWorker?.controller?.postMessage({ type: "sign-out" });
        router.replace("/login");
        router.refresh();
      }}
    >
      Salir
    </button>
  );
}
