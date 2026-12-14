"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { Button } from "@/components/ui/button";
import { authClient } from "@/lib/auth-client";

export function SignInButton() {
  const [pending, setPending] = useState(false);
  return (
    <Button
      size="lg"
      disabled={pending}
      onClick={async () => {
        setPending(true);
        // A rejected account comes back to /login?error=no_access.
        const { error } = await authClient.signIn.social({ provider: "github", callbackURL: "/", errorCallbackURL: "/login" });
        if (error) setPending(false);
      }}
    >
      {pending ? "Abriendo GitHub…" : "Entrar con GitHub"}
    </Button>
  );
}

export function SignOutButton({ variant = "ghost" }: { variant?: "ghost" | "outline" }) {
  const router = useRouter();
  return (
    <Button
      variant={variant}
      size="sm"
      onClick={async () => {
        await authClient.signOut();
        router.replace("/login");
      }}
    >
      Salir
    </Button>
  );
}
