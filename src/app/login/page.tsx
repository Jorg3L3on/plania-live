import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { Suspense } from "react";
import { SignInForm } from "@/components/auth/auth-buttons";
import { SignOutButton } from "@/components/auth/sign-out-button";
import { Door, DoorState, LockArt } from "@/components/screen/door";
import { getViewer } from "@/server/viewer";

export const metadata: Metadata = { title: "Entrar · Plania Light" };

export default function LoginPage({ searchParams }: PageProps<"/login">) {
  return (
    <Door
      clock
      foot={
        <>
          <span>Sin registro. Light nunca se conecta a tu Mac.</span>
          <span>Plania decide · Light solo mira</span>
        </>
      }
    >
      <Suspense fallback={<div className="lt-sk" style={{ height: 380 }} aria-hidden />}>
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
      <DoorState label="Otra cuenta" art={<LockArt />} title="No tienes acceso" action={<SignOutButton variant="pill" />}>
        <p className="lt-state-text">Solo la cuenta de quien usa Plania puede entrar.</p>
      </DoorState>
    );
  }

  return (
    <>
      <span className="cor-label">Solo lectura · una sola cuenta</span>
      <div>
        <h1 className="lt-door-title">{connecting ? "Entra para conectar Claude" : "Entrar"}</h1>
        <p className="lt-door-lede">
          {connecting ? "Claude solo podrá leer y dejar ideas: nada más." : "Ventana de solo lectura a Plania. Una sola cuenta, la tuya."}
        </p>
      </div>
      <SignInForm />
    </>
  );
}
