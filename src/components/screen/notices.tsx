import { SCHEMA_VERSION } from "@/contract/light-contract";
import type { SyncStateRow } from "@/server/screen-data";

/** Plania local speaks another contract version: Light kept the last snapshot it understood. */
export function UpdateNotice({ state }: { state: SyncStateRow | null }) {
  if (state?.schemaVersion == null || state.schemaVersion === SCHEMA_VERSION) return null;
  return (
    <div role="alert" className="rounded-xl border border-te-toca/40 bg-te-toca/10 p-4 text-sm">
      <p className="font-semibold text-te-toca">Actualiza Plania Light</p>
      <p className="mt-1 text-muted-foreground">
        Plania local envía la versión {state.schemaVersion} del contrato y esta versión de Light entiende la {SCHEMA_VERSION}.
        Lo que ves es la última foto que Light pudo leer.
      </p>
    </div>
  );
}

export function EmptyState() {
  return (
    <div className="rounded-xl border border-dashed p-8 text-center">
      <p className="font-medium">Aún no hay foto de Plania</p>
      <p className="mt-2 text-sm text-muted-foreground">
        Cuando Plania local envíe su primera sincronización, tus proyectos aparecerán aquí.
      </p>
    </div>
  );
}
