import type { Metadata } from "next";
import { Suspense } from "react";
import { NoAccess } from "@/components/auth/no-access";
import { SignOutButton } from "@/components/auth/sign-out-button";
import { InstallCard, PushOptIn } from "@/components/salud/app";
import { AUDIT_NOTE, AuditList, BeatGauge, BeatStrip, Gauges, UsageFacts, VitalFigures } from "@/components/salud/health";
import { ClientsPanel, PasskeyPanel, SessionsPanel, TwoFactorPanel } from "@/components/salud/security";
import { Shell, waitingOf } from "@/components/screen/shell";
import { ListSkeleton } from "@/components/screen/skeletons";
import { SCHEMA_VERSION } from "@/contract/light-contract";
import { getDb } from "@/db";
import { byTightest, HEADROOM_WARN_PCT, headroomLine, summarizeBeats, usedPct } from "@/lib/health-view";
import { BEAT_BUCKET_MS } from "@/server/apply-snapshot";
import { getAudit } from "@/server/audit";
import { getBeats, getVitals } from "@/server/health";
import { readHome, readPulse } from "@/server/screen-data";
import { getSecurity, securityPanelsProps } from "@/server/security";
import { estimateHeadroom, FREE_TIERS, getUsage } from "@/server/usage";
import { requireViewer } from "@/server/viewer";

export const metadata: Metadata = { title: "Salud · Plania Light" };

const AUDIT_SHOWN = 30;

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
  const watch = [tightPct >= HEADROOM_WARN_PCT, contractOff, beat.rejected > 0].filter(Boolean).length;
  const panels = security ? securityPanelsProps(security) : null;
  const lede = headroomLine(gauges, FREE_TIERS.neon.suspendAfterMin);

  return (
    <Shell active="salud" pulse={pulse} waiting={waitingOf(projects)} wide>
      <div className="sa-page">
        <main className="sa-main">
          <section className="lt-glass sa-hero" aria-labelledby="salud-h">
            <div className="sa-hero-labels">
              <span className="cor-label">Salud · capas gratuitas</span>
              <span className="cor-label">Proyección a 30 días</span>
            </div>
            <h1 id="salud-h" className="cor-h1 lt-rise">
              {rejectedLast ? <span className="lt-bad">El último sync no se guardó.</span> : synced ? "Todo al día." : "Esperando a Plania."}
              {watch > 0 && (
                <>
                  {" "}
                  <span className="cor-amber">{watch === 1 ? "Una cosa que vigilar." : `${watch} cosas que vigilar.`}</span>
                </>
              )}
            </h1>
            {lede && <p className="sa-lede">{lede}</p>}
            <Gauges rows={gauges} />
            <UsageFacts
              ideasUsed={usage.ideasUsed}
              ideasLimit={usage.ideasLimit}
              ideasResetAt={usage.ideasResetAt}
              syncCount={usage.syncCount}
              hits={usage.hits}
              rows={usage.rows}
              checkedOn={FREE_TIERS.checkedOn}
            />
          </section>

          <section className="lt-glass sa-log-card" aria-labelledby="registro-h">
            <div className="sa-log-head">
              <h2 id="registro-h" className="cor-label">
                Registro
              </h2>
              <span className="lt-cap">últimas {AUDIT_SHOWN}</span>
            </div>
            <AuditList rows={audit} />
            <p className="lt-cap cor-muted">{AUDIT_NOTE}</p>
          </section>
        </main>

        {/* First on a wide screen (CSS order), after the hero on a phone; nothing in it takes focus. */}
        <aside className="sa-pulse" aria-labelledby="latido-h">
          <h2 id="latido-h" className="lt-sr">
            Latido de sincronización · 24 h
          </h2>
          <BeatGauge summary={beat} bucketMin={bucketMin} lastSyncAt={usage.lastSyncAt} lastOk={usage.lastOk} />
          <BeatStrip summary={beat} bucketMin={bucketMin} />
          <section className="sa-speed" aria-labelledby="velocidad-h">
            <h2 id="velocidad-h" className="cor-label">
              Velocidad · tus visitas, p75
            </h2>
            <VitalFigures vitals={vitals} />
          </section>
          <ul className="sa-chips" aria-label="Resumen">
            <li className={rejectedLast ? "sa-chip lt-bad" : synced ? "sa-chip lt-good" : "sa-chip"}>
              {rejectedLast ? "Sync rechazado" : synced ? "Sync correcto" : "Sin sync"}
            </li>
            {contract != null && (
              <li className={contractOff ? "sa-chip cor-amber" : "sa-chip"}>
                Contrato v{contract}
                {contractOff && ` · Light espera v${SCHEMA_VERSION}`}
              </li>
            )}
            {state?.planiaVersion && <li className="sa-chip">Plania {state.planiaVersion}</li>}
            {panels && panels.passkey.passkeys.length > 0 && <li className="sa-chip lt-good">Passkey activa</li>}
          </ul>
        </aside>

        <aside className="sa-side" aria-label="Este dispositivo y el acceso">
          <section className="lt-glass flat sa-card" aria-labelledby="app-h">
            <h2 id="app-h" className="cor-label">
              Esta app
            </h2>
            <InstallCard />
            <PushOptIn />
          </section>

          {panels ? (
            <>
              <h2 className="lt-sr">Acceso</h2>
              <div className="lt-glass flat sa-card">
                <SessionsPanel {...panels.sessions} />
              </div>
              <div className="lt-glass flat sa-card">
                <ClientsPanel {...panels.clients} />
              </div>
              <section className="lt-glass flat sa-card" aria-labelledby="llaves-h">
                <h3 id="llaves-h" className="cor-label">
                  Passkey y dos factores
                </h3>
                <PasskeyPanel {...panels.passkey} />
                <TwoFactorPanel {...panels.twoFactor} />
              </section>
            </>
          ) : (
            <p className="lt-cap">No se pudo leer la sesión actual.</p>
          )}

          <div className="sa-phone-only">
            <SignOutButton variant="outline" />
          </div>
        </aside>
      </div>
    </Shell>
  );
}
