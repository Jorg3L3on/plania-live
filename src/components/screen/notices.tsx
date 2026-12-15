import { SCHEMA_VERSION } from "@/contract/light-contract";
import type { SyncStateRow } from "@/server/screen-data";

/** Plania local speaks another contract version: Light kept the last snapshot it understood. */
export function UpdateNotice({ state }: { state: SyncStateRow | null }) {
  if (state?.schemaVersion == null || state.schemaVersion === SCHEMA_VERSION) return null;
  return (
    <div role="alert" className="cor-notice">
      <p className="cor-label amber">Actualiza Plania Light</p>
      <p className="mt-1">
        Plania local envía la versión {state.schemaVersion} del contrato y esta versión de Light entiende la {SCHEMA_VERSION}.
        Lo que ves es la última foto que Light pudo leer.
      </p>
    </div>
  );
}

export function EmptyState() {
  return (
    <div className="cor-empty">
      <p className="cor-h2">Aún no hay foto de Plania</p>
      <p className="cor-text">
        Cuando Plania local envíe su primera sincronización, tus proyectos aparecerán aquí.
      </p>
    </div>
  );
}
