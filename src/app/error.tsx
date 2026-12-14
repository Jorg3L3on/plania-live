"use client";

import { Button } from "@/components/ui/button";

export default function ErrorPage({ reset }: { error: Error & { digest?: string }; reset: () => void }) {
  return (
    <main className="flex flex-1 flex-col items-center justify-center gap-3 px-6 text-center">
      <p className="text-lg font-medium">No se pudo leer la foto de Plania</p>
      <p className="text-sm text-muted-foreground">Vuelve a intentarlo en un momento.</p>
      <Button variant="outline" size="sm" onClick={reset}>
        Reintentar
      </Button>
    </main>
  );
}
