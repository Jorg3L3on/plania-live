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
    <Door label="Conexión de Claude" size="wide" foot={<span>El nombre es el que la aplicación dice de sí misma.</span>}>
      <Suspense fallback={<div className="lt-sk" style={{ height: 420 }} aria-hidden />}>
        <ConsentContent searchParams={searchParams} />
      </Suspense>
    </Door>
  );
}

/** The client's monogram and Light's, joined by a short accent line (a quiet one when the link no longer works). */
function Monograms({ client, off = false }: { client: string; off?: boolean }) {
  const letter = client.trim().slice(0, 1).toUpperCase() || "?";
  return (
    <div className="lt-monos" aria-hidden>
      <span className="lt-monos-client">{letter}</span>
      <span className={off ? "lt-monos-line off" : "lt-monos-line"} />
      <span className="lt-monos-light">P</span>
    </div>
  );
}

async function ConsentContent({ searchParams }: Pick<PageProps<"/consent">, "searchParams">) {
  const viewer = await requireViewer();
  if (viewer.access !== "owner") return <NoAccess name={viewer.name} bare />;

  const request = await readConsentRequest(await searchParams);
  if (!request) {
    return (
      <>
        <Monograms client="Claude" off />
        <span className="cor-label">Enlace caducado</span>
        <h1 className="lt-door-title">Este enlace ya no sirve</h1>
        <p className="lt-state-text">Vuelve a conectar Plania Light desde Claude.</p>
      </>
    );
  }

  // client_name is what the client says about itself, shown as plain text and never as a link.
  const name = request.clientName ?? "Una aplicación";
  const reads = request.scopes.includes(MCP_SCOPE) || request.scopes.length === 0;
  return (
    <>
      <Monograms client={name} />
      <span className="cor-label">Permiso · se retira en Salud</span>
      <h1 className="lt-door-title">
        {name} <span className="cor-muted">quiere conectarse a Plania Light.</span>
      </h1>
      <ul className="lt-perms">
        {reads && (
          <li>
            <CheckIcon size={18} strokeWidth="2.4" />
            <span>Leer proyectos, Te toca, quién trabaja, PRs, actividad y estado de la sincronización.</span>
          </li>
        )}
        {reads && (
          <li>
            <CheckIcon size={18} strokeWidth="2.4" />
            <span>Dejar ideas en tu nombre, que tú decides en Plania.</span>
          </li>
        )}
        {request.scopes.includes("offline_access") && (
          <li>
            <CheckIcon size={18} strokeWidth="2.4" />
            <span>Seguir conectado sin volver a pedirte permiso (30 días).</span>
          </li>
        )}
        <li className="no">
          <CloseIcon size={18} strokeWidth="2.4" />
          <span>No puede aprobar, responder, despertar agentes ni cambiar nada en Plania.</span>
        </li>
      </ul>
      <ConsentButtons />
      <p className="lt-cap lt-door-note">Puedes retirar este permiso cuando quieras en Salud.</p>
    </>
  );
}
