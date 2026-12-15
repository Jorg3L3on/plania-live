import type { Metadata } from "next";
import { Suspense } from "react";
import { NoAccess } from "@/components/auth/no-access";
import { SignOutButton } from "@/components/auth/sign-out-button";
import { InstallCard, PushOptIn } from "@/components/salud/app";
import { AUDIT_NOTE, AuditList, BeatCard, Gauges, UsageFacts, VitalTiles } from "@/components/salud/health";
import { ClientsPanel, PasskeyPanel, SessionsPanel, TwoFactorPanel } from "@/components/salud/security";
import { Shell, waitingOf } from "@/components/screen/shell";
import { ListSkeleton } from "@/components/screen/skeletons";
import { SCHEMA_VERSION } from "@/contract/light-contract";
import { getDb } from "@/db";
import { byTightest, pctLabel, summarizeBeats, usedPct } from "@/lib/health-view";
import { BEAT_BUCKET_MS } from "@/server/apply-snapshot";
import { getAudit } from "@/server/audit";
import { getBeats, getVitals } from "@/server/health";
import { readHome, readPulse } from "@/server/screen-data";
import { getSecurity, securityPanelsProps } from "@/server/security";
import { estimateHeadroom, FREE_TIERS, getUsage } from "@/server/usage";
import { requireViewer } from "@/server/viewer";

export const metadata: Metadata = { title: "Salud · Plania Light" };

const AUDIT_SHOWN = 30;
const WARN_PCT = 80;

/** Owner-only: how Light itself is doing. Its only writes are the owner's own security and push choices. */
export default function SaludPage() {
  return (
    <Suspense fallback={<ListSkeleton active="salud" />}>
      <SaludContent />
    </Suspense>
  );
}

async function SaludContent() {
  const viewer = await requireViewer();
  if (viewer.access !== "owner") return <NoAccess name={viewer.name} />;

  const db = getDb();
  // The request is already dynamic (the session was read).
  const now = new Date();
  const [pulse, { state, projects }, usage, beats, vitals, audit, security] = await Promise.all([
    readPulse(),
    readHome(),
    getUsage(db, now),
    getBeats(db, now),
    getVitals(db),
    getAudit(db, AUDIT_SHOWN),
    viewer.userId ? getSecurity(db, { userId: viewer.userId, sessionId: viewer.sessionId }, now) : null,
  ]);

  const bucketMin = BEAT_BUCKET_MS / 60_000;
  const beat = summarizeBeats(beats, now.getTime(), BEAT_BUCKET_MS);
  const gauges = byTightest(estimateHeadroom(usage));
  const tightest = gauges[0];
  const tightPct = tightest ? usedPct(tightest) : 0;
  const synced = !!usage.lastSyncAt;
  const rejectedLast = synced && !usage.lastOk;
  const contract = state?.schemaVersion ?? null;
  const contractOff = contract != null && contract !== SCHEMA_VERSION;
  const watch = [tightPct >= WARN_PCT, contractOff, beat.rejected > 0].filter(Boolean).length;
  const panels = security ? securityPanelsProps(security) : null;

  return (
    <Shell active="salud" pulse={pulse} waiting={waitingOf(projects)} wide>
      <section className="lt-hero" aria-label="Estado de Light">
        <div className="lt-hero-main">
          <span className="cor-label">Salud</span>
          <h1 className="cor-h1 lt-rise">
            {rejectedLast ? <span className="lt-bad">El último sync no se guardó.</span> : synced ? "Todo al día." : "Esperando a Plania."}
            {watch > 0 && (
              <>
                {" "}
                <span className="cor-amber">{watch === 1 ? "Una cosa que vigilar." : `${watch} cosas que vigilar.`}</span>
              </>
            )}
          </h1>
        </div>
        <ul className="lt-chips" aria-label="Resumen">
          <li className={rejectedLast ? "lt-pill bad" : synced ? "lt-pill sa-ok" : "lt-pill"}>
            {rejectedLast ? "Sync rechazado" : synced ? "Sync correcto" : "Sin sync"}
          </li>
          {contract != null && (
            <li className={contractOff ? "lt-pill sa-warn" : "lt-pill sa-ok"}>
              Contrato v{contract}
              {contractOff && ` · Light espera v${SCHEMA_VERSION}`}
            </li>
          )}
          {state?.planiaVersion && <li className="lt-pill">Plania {state.planiaVersion}</li>}
          {panels && panels.passkey.passkeys.length > 0 && <li className="lt-pill sa-ok">Passkey activa</li>}
        </ul>
      </section>

      <main className="lt-main">
        <div className="lt-col">
          <BeatCard summary={beat} bucketMin={bucketMin} lastSyncAt={usage.lastSyncAt} lastOk={usage.lastOk} syncCount={usage.syncCount} />

          <section className="flex flex-col gap-3" aria-labelledby="capas-h">
            <div className="lt-card-head px-0.5">
              <h2 id="capas-h" className="cor-label">
                Capas gratuitas
              </h2>
              <span className="cor-cap">proyección a 30 días desde las últimas 24 h</span>
            </div>
            {tightest?.label === "Neon · cómputo" && tightPct > 0 && (
              <p className={tightPct >= WARN_PCT ? "cor-amber text-[13.5px]" : "cor-body text-[13.5px]"}>
                Lo más cerca de su límite es el cómputo de Neon ({pctLabel(tightPct)}): cada sync lo mantiene despierto{" "}
                {FREE_TIERS.neon.suspendAfterMin} min.
              </p>
            )}
            <Gauges rows={gauges} />
            <UsageFacts
              ideasUsed={usage.ideasUsed}
              ideasLimit={usage.ideasLimit}
              ideasResetAt={usage.ideasResetAt}
              hits={usage.hits}
              rows={usage.rows}
            />
            <p className="cor-cap">
              Cifras de Vercel Hobby y Neon Free consultadas el {FREE_TIERS.checkedOn} en su documentación. Solo ve lo que
              Light registra: /api/sync y la base.
            </p>
          </section>

          <section className="lt-card" aria-labelledby="velocidad-h">
            <div className="lt-card-head">
              <h2 id="velocidad-h" className="cor-label">
                Velocidad · tus visitas, p75
              </h2>
            </div>
            <VitalTiles vitals={vitals} />
          </section>

          <section className="lt-card" aria-labelledby="registro-h">
            <div className="lt-card-head flex-wrap">
              <h2 id="registro-h" className="cor-label">
                Registro
              </h2>
              <span className="cor-cap">últimas {AUDIT_SHOWN}</span>
            </div>
            <AuditList rows={audit} />
            <p className="cor-cap">{AUDIT_NOTE}</p>
          </section>
        </div>

        <aside className="lt-aside" aria-label="Este dispositivo y el acceso">
          <section className="lt-card" aria-labelledby="app-h">
            <h2 id="app-h" className="cor-label">
              Esta app
            </h2>
            <InstallCard />
            <PushOptIn />
          </section>

          {panels ? (
            <>
              <h2 className="lt-sr">Acceso</h2>
              <div className="lt-card">
                <SessionsPanel {...panels.sessions} />
              </div>
              <div className="lt-card">
                <ClientsPanel {...panels.clients} />
              </div>
              <div className="lt-card">
                <PasskeyPanel {...panels.passkey} />
              </div>
              <div className="lt-card">
                <TwoFactorPanel {...panels.twoFactor} />
              </div>
            </>
          ) : (
            <p className="cor-text text-[13px]">No se pudo leer la sesión actual.</p>
          )}

          <div className="sa-phone-only">
            <SignOutButton variant="outline" />
          </div>
        </aside>
      </main>
    </Shell>
  );
}
