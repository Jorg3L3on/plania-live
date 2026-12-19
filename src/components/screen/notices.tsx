import { SCHEMA_VERSION } from "@/contract/light-contract";
import type { SyncStateRow } from "@/server/screen-data";
import { WaitingArt } from "./door";
import { CheckIcon } from "./icons";

/** Plania local speaks another contract version: Light kept the last snapshot it understood. */
export function UpdateNotice({ state }: { state: SyncStateRow | null }) {
  if (state?.schemaVersion == null || state.schemaVersion === SCHEMA_VERSION) return null;
  return (
    <div role="alert" className="lt-glass lt-update">
      <p className="lt-state-numeral" aria-hidden>
        v{state.schemaVersion}
      </p>
      <div>
        <p className="cor-label amber">Actualiza Plania Light</p>
        <p>
          Plania local envía la versión {state.schemaVersion} del contrato y esta versión de Light entiende la {SCHEMA_VERSION}.
          Lo que ves es la última foto que Light pudo leer.
        </p>
      </div>
    </div>
  );
}

/**
 * Before the first sync: the three things a fresh Light needs, the first two already true if you can read this
 * (the page loaded, so the database answers; you are signed in, so the owner exists).
 */
export function EmptyState({ rejected = false }: { rejected?: boolean }) {
  return (
    <section aria-labelledby="primera-foto" className="lt-glass lt-state lt-rise">
      <span className="cor-label">Primera vez · sin foto</span>
      <WaitingArt />
      <h1 id="primera-foto" className="lt-state-title">
        Aún no hay foto de Plania
      </h1>
      <p className="lt-state-text">Light está lista y esperando. Falta un paso, y se da en tu Mac.</p>
      <ol className="lt-steps">
        <li className="lt-step done">
          <span className="lt-step-mark">
            <CheckIcon size={12} />
          </span>
          <div>
            <p className="font-medium">Base de datos conectada</p>
            <p className="cor-text">Las tablas existen y responden.</p>
          </div>
        </li>
        <li className="lt-step done">
          <span className="lt-step-mark">
            <CheckIcon size={12} />
          </span>
          <div>
            <p className="font-medium">Cuenta de dueño creada</p>
            <p className="cor-text">Has entrado con ella; nadie más puede.</p>
          </div>
        </li>
        <li className="lt-step now">
          <span className="lt-step-mark">3</span>
          <div>
            <p className="font-medium">Primera sincronización</p>
            <p className="cor-text">
              En Plania local, pon la dirección de esta página y el mismo secreto que <span className="lt-code">PLANIA_LIGHT_SECRET</span>.
              Plania enviará su primera foto en menos de cinco minutos y esta pantalla se llenará sola.
            </p>
            {rejected && (
              <p className="cor-text lt-bad mt-1">Llegó un intento que Light rechazó: revisa que el secreto sea el mismo en los dos lados.</p>
            )}
          </div>
        </li>
      </ol>
      <p className="lt-cap lt-state-foot">Light nunca llama a tu Mac: espera.</p>
    </section>
  );
}
