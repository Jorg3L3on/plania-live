"use client";

import { BrokenArt, Door, DoorState } from "@/components/screen/door";

// `retry` fetches the segment again and renders it (node_modules/next/dist/docs/app/api-reference/file-conventions/error.md).
export default function ErrorPage({ error, retry }: { error: unknown; retry: () => void }) {
  const digest = error instanceof Error && "digest" in error && typeof error.digest === "string" ? error.digest : null;
  return (
    <Door size="state" home>
      <DoorState
        label="Sin lectura"
        art={<BrokenArt />}
        title="No se pudo leer la foto de Plania"
        action={
          <button type="button" className="cor-btn primary" onClick={retry}>
            Reintentar
          </button>
        }
      >
        <p className="lt-state-text">Tus datos están a salvo: esto es Light sin poder leerlos ahora mismo. Vuelve a intentarlo en un momento.</p>
        {digest && <p className="cor-cap lt-state-ref">Referencia {digest}</p>}
      </DoorState>
    </Door>
  );
}
