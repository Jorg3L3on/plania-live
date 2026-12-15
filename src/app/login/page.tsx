import { redirect } from "next/navigation";
import { Suspense } from "react";
import { SignInButton, SignOutButton } from "@/components/auth/auth-buttons";
import { getViewer } from "@/server/viewer";

export default function LoginPage({ searchParams }: PageProps<"/login">) {
  return (
    <main className="flex flex-1 flex-col items-center justify-center gap-6 px-6 text-center">
      <h1 className="text-3xl font-semibold tracking-tight">
        Plania <span className="text-muted-foreground">Light</span>
      </h1>
      <Suspense fallback={<div className="h-10" />}>
        <LoginContent searchParams={searchParams} />
      </Suspense>
    </main>
  );
}

async function LoginContent({ searchParams }: Pick<PageProps<"/login">, "searchParams">) {
  const [viewer, params] = await Promise.all([getViewer(), searchParams]);
  // Claude connecting to /api/mcp: Better Auth sent the owner here with a signed OAuth request
  // (?…&sig=…). Signing in with GitHub on this page resumes that flow (see auth-client.ts).
  const connecting = typeof params.sig === "string";
  if (viewer.access === "owner" && !connecting) redirect("/");

  // Better Auth sends a rejected GitHub account back here with ?error=no_access (or another code).
  if (viewer.access === "denied" || params.error) {
    return (
      <div className="flex flex-col items-center gap-3">
        <p className="text-lg font-medium">No tienes acceso</p>
        <p className="max-w-xs text-sm text-muted-foreground">Solo la cuenta de GitHub de quien usa Plania puede entrar.</p>
        {viewer.access === "denied" ? <SignOutButton variant="outline" /> : <SignInButton />}
      </div>
    );
  }

  return (
    <div className="flex flex-col items-center gap-3">
      <p className="max-w-xs text-sm text-muted-foreground">
        {connecting ? "Entra con GitHub para conectar Claude a Plania Light." : "Ventana de solo lectura a Plania."}
      </p>
      <SignInButton />
    </div>
  );
}
