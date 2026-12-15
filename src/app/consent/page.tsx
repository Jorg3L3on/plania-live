import { Suspense } from "react";
import { ConsentButtons } from "@/components/auth/consent-buttons";
import { NoAccess } from "@/components/auth/no-access";
import { MCP_SCOPE } from "@/lib/auth-config";
import { readConsentRequest } from "@/server/consent";
import { requireViewer } from "@/server/viewer";

/**
 * Where Better Auth sends the owner when Claude (or Claude Code) asks to connect to /api/mcp.
 * Only the allowed GitHub account gets here with a session; anyone else sees «No tienes acceso».
 */
export default function ConsentPage({ searchParams }: PageProps<"/consent">) {
  return (
    <main className="flex flex-1 flex-col items-center justify-center gap-6 px-6 text-center">
      <h1 className="text-3xl font-semibold tracking-tight">
        Plania <span className="text-muted-foreground">Light</span>
      </h1>
      <Suspense fallback={<div className="h-40" />}>
        <ConsentContent searchParams={searchParams} />
      </Suspense>
    </main>
  );
}

async function ConsentContent({ searchParams }: Pick<PageProps<"/consent">, "searchParams">) {
  const viewer = await requireViewer();
  if (viewer.access !== "owner") return <NoAccess name={viewer.name} />;

  const request = await readConsentRequest(await searchParams);
  if (!request) {
    return (
      <div className="flex max-w-sm flex-col items-center gap-2">
        <p className="text-lg font-medium">Este enlace ya no sirve</p>
        <p className="text-sm text-muted-foreground">Vuelve a conectar Plania Light desde Claude.</p>
      </div>
    );
  }

  // client_name is what the client says about itself, shown as plain text and never as a link.
  const name = request.clientName ?? "Una aplicación";
  return (
    <div className="flex max-w-sm flex-col items-center gap-5">
      <p className="text-lg">
        <span className="font-medium">{name}</span> quiere conectarse a Plania Light.
      </p>
      <ul className="space-y-1.5 text-left text-sm text-muted-foreground">
        {request.scopes.includes(MCP_SCOPE) || request.scopes.length === 0 ? (
          <li>Leer proyectos, Te toca, quién trabaja, PRs, actividad y estado de la sincronización.</li>
        ) : null}
        {request.scopes.includes("offline_access") && <li>Seguir conectado sin volver a pedirte permiso (30 días).</li>}
        <li>No puede aprobar, responder, despertar agentes ni cambiar nada en Plania.</li>
      </ul>
      <ConsentButtons />
    </div>
  );
}
