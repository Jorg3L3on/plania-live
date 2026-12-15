"use client";

import { Door } from "@/components/screen/door";

export default function ErrorPage({ error, reset }: { error: Error & { digest?: string }; reset: () => void }) {
  return (
    <Door>
      <h1>No se pudo leer la foto de Plania</h1>
      <p className="cor-text">Tus datos están a salvo: esto es Light sin poder leerlos ahora mismo. Vuelve a intentarlo en un momento.</p>
      {error.digest && <p className="cor-cap">Referencia {error.digest}</p>}
      <button type="button" className="cor-btn primary" onClick={reset}>
        Reintentar
      </button>
    </Door>
  );
}
