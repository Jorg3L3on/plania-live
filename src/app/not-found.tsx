import Link from "next/link";

export default function NotFound() {
  return (
    <main className="flex flex-1 flex-col items-center justify-center gap-3 px-6 text-center">
      <p className="text-lg font-medium">No está en la última foto de Plania</p>
      <p className="text-sm text-muted-foreground">Puede que el proyecto ya no exista o que Plania aún no lo haya enviado.</p>
      <Link href="/" className="text-sm underline underline-offset-4">
        Volver a los proyectos
      </Link>
    </main>
  );
}
