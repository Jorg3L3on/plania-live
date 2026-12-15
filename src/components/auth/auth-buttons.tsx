"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { Button } from "@/components/ui/button";
import { authClient } from "@/lib/auth-client";

const FIELD = "h-10 w-full rounded-md border bg-background px-3 text-sm";

/**
 * Email and password. During a Claude connection the page URL carries the signed OAuth request;
 * `oauthProviderClient()` adds it to this sign-in, and Better Auth answers with the next OAuth
 * step, which the client follows. Otherwise it goes to the screen.
 */
export function SignInForm() {
  const router = useRouter();
  const [pending, setPending] = useState(false);
  const [failed, setFailed] = useState<"credentials" | "too_many" | null>(null);

  return (
    <form
      className="flex w-full max-w-xs flex-col gap-3 text-left"
      onSubmit={async (event) => {
        event.preventDefault();
        const form = new FormData(event.currentTarget);
        setPending(true);
        setFailed(null);
        const { data, error } = await authClient.signIn.email({
          email: String(form.get("email") ?? ""),
          password: String(form.get("password") ?? ""),
        });
        if (error) {
          setPending(false);
          setFailed(error.status === 429 ? "too_many" : "credentials");
          return;
        }
        // An OAuth hand-back is a redirect the client already follows; nothing to do here then.
        if (data && "redirect" in data && data.redirect) return;
        router.replace("/");
        router.refresh();
      }}
    >
      <label className="flex flex-col gap-1 text-sm">
        Correo
        <input name="email" type="email" autoComplete="username" required className={FIELD} />
      </label>
      <label className="flex flex-col gap-1 text-sm">
        Contraseña
        <input name="password" type="password" autoComplete="current-password" required className={FIELD} />
      </label>
      {failed && (
        <p role="alert" className="text-sm text-destructive">
          {failed === "too_many" ? "Demasiados intentos. Espera unos minutos." : "Correo o contraseña incorrectos."}
        </p>
      )}
      <Button type="submit" size="lg" disabled={pending}>
        {pending ? "Entrando…" : "Entrar"}
      </Button>
    </form>
  );
}

export function SignOutButton({ variant = "ghost" }: { variant?: "ghost" | "outline" | "quiet" }) {
  const router = useRouter();
  const signOut = async () => {
    await authClient.signOut();
    router.replace("/login");
  };
  if (variant === "quiet") {
    return (
      <button type="button" className="cor-btn quiet small" onClick={signOut}>
        Salir
      </button>
    );
  }
  return (
    <Button variant={variant} size="sm" onClick={signOut}>
      Salir
    </Button>
  );
}
