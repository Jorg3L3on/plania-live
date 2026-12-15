import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { Suspense } from "react";
import { SignInForm } from "@/components/auth/auth-buttons";
import { SignOutButton } from "@/components/auth/sign-out-button";
import { Door } from "@/components/screen/door";
import { getViewer } from "@/server/viewer";

export const metadata: Metadata = { title: "Entrar · Plania Light" };

export default function LoginPage({ searchParams }: PageProps<"/login">) {
  return (
    <Door>
      <Suspense fallback={<div className="lt-sk" style={{ height: 232 }} aria-hidden />}>
        <LoginContent searchParams={searchParams} />
      </Suspense>
    </Door>
  );
}

async function LoginContent({ searchParams }: Pick<PageProps<"/login">, "searchParams">) {
  const [viewer, params] = await Promise.all([getViewer(), searchParams]);
  // Claude connecting to /api/mcp: Better Auth sent the owner here with a signed OAuth request
  // (?…&sig=…). Signing in on this page resumes that flow (see auth-client.ts).
  const connecting = typeof params.sig === "string";
  if (viewer.access === "owner" && !connecting) redirect("/");

  // Signed in, but not as OWNER_EMAIL (e.g. after it changed).
  if (viewer.access === "denied") {
    return (
      <>
        <h1>No tienes acceso</h1>
        <p className="cor-text">Solo la cuenta de quien usa Plania puede entrar.</p>
        <SignOutButton variant="outline" />
      </>
    );
  }

  return (
    <>
      <div>
        <h1>{connecting ? "Entra para conectar Claude" : "Entrar"}</h1>
        <p className="cor-text mt-1.5">
          {connecting ? "Claude solo podrá leer y dejar ideas: nada más." : "Ventana de solo lectura a Plania. Una sola cuenta, la tuya."}
        </p>
      </div>
      <SignInForm />
    </>
  );
}
