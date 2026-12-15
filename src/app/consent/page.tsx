import type { Metadata } from "next";
import { Suspense } from "react";
import { ConsentButtons } from "@/components/auth/consent-buttons";
import { NoAccess } from "@/components/auth/no-access";
import { Door } from "@/components/screen/door";
import { CheckIcon, CloseIcon } from "@/components/screen/icons";
import { MCP_SCOPE } from "@/lib/auth-config";
import { readConsentRequest } from "@/server/consent";
import { requireViewer } from "@/server/viewer";

export const metadata: Metadata = { title: "Conectar · Plania Light" };

/**
 * Where Better Auth sends the owner when Claude (or Claude Code) asks to connect to /api/mcp.
 * Only the owner (`OWNER_EMAIL`) gets here with a session; anyone else sees «No tienes acceso».
 */
export default function ConsentPage({ searchParams }: PageProps<"/consent">) {
  return (
    <Door label="Conexión de Claude">
      <Suspense fallback={<div className="lt-sk" style={{ height: 220 }} aria-hidden />}>
        <ConsentContent searchParams={searchParams} />
      </Suspense>
    </Door>
  );
}

async function ConsentContent({ searchParams }: Pick<PageProps<"/consent">, "searchParams">) {
  const viewer = await requireViewer();
  if (viewer.access !== "owner") return <NoAccess name={viewer.name} bare />;

  const request = await readConsentRequest(await searchParams);
  if (!request) {
    return (
      <>
        <h1>Este enlace ya no sirve</h1>
        <p className="cor-text">Vuelve a conectar Plania Light desde Claude.</p>
      </>
    );
  }

  // client_name is what the client says about itself, shown as plain text and never as a link.
  const name = request.clientName ?? "Una aplicación";
  const reads = request.scopes.includes(MCP_SCOPE) || request.scopes.length === 0;
  return (
    <>
      <h1>
        <span className="break-words">{name}</span> <span className="cor-muted">quiere conectarse a Plania Light.</span>
      </h1>
      <ul className="lt-lines">
        {reads && (
          <li className="lt-quiet items-start">
            <CheckIcon size={16} className="mt-0.5" />
            Leer proyectos, Te toca, quién trabaja, PRs, actividad y estado de la sincronización.
          </li>
        )}
        {reads && (
          <li className="lt-quiet items-start">
            <CheckIcon size={16} className="mt-0.5" />
            Dejar ideas en tu nombre, que tú decides en Plania.
          </li>
        )}
        {request.scopes.includes("offline_access") && (
          <li className="lt-quiet items-start">
            <CheckIcon size={16} className="mt-0.5" />
            Seguir conectado sin volver a pedirte permiso (30 días).
          </li>
        )}
        <li className="lt-quiet items-start">
          <CloseIcon size={16} className="mt-0.5 !text-[var(--cor-muted)]" />
          No puede aprobar, responder, despertar agentes ni cambiar nada en Plania.
        </li>
      </ul>
      <p className="cor-cap">Puedes retirar este permiso cuando quieras en Salud.</p>
      <ConsentButtons />
    </>
  );
}
