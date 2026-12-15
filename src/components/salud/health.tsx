import type { CSSProperties } from "react";
import { LocalTime, RelativeTime } from "@/components/screen/local-time";
import {
  beatLabel,
  beatLine,
  formatAmount,
  formatVital,
  pctLabel,
  rateVital,
  usedPct,
  VITAL_BUDGET,
  type BeatSummary,
  type VitalName,
  type VitalRating,
} from "@/lib/health-view";
import { AUDIT_LABELS, AUDIT_MAX, type AuditKind, type AuditRow } from "@/server/audit";
import type { VitalSummary } from "@/server/health";
import type { DoorHits, Headroom } from "@/server/usage";

// Salud's server pieces. Everything here is read-only and renders numbers and fixed words; times go through the
// client time components so they show in the viewer's time zone.

const nf = new Intl.NumberFormat("es");

// ---------------------------------------------------------------------------
// Latido
// ---------------------------------------------------------------------------

const TICK_W = 4;
const STRIP_H = 44;

/** The last 24 h, one tick per bucket: violet stored, dim silent, red refused. Three paths, not 288 elements. */
export function BeatStrip({ summary, bucketMin }: { summary: BeatSummary; bucketMin: number }) {
  const paths: Record<"ok" | "none" | "bad", string[]> = { ok: [], none: [], bad: [] };
  summary.ticks.forEach((t, i) => {
    const x = i * TICK_W + TICK_W / 2;
    // Silent buckets are short stubs; beats stand up.
    paths[t.state].push(t.state === "none" ? `M${x} 36V30` : `M${x} 36V10`);
  });
  const width = summary.ticks.length * TICK_W;
  return (
    <div className="flex flex-col gap-2">
      <svg
        role="img"
        aria-label={beatLabel(summary, bucketMin)}
        viewBox={`0 0 ${width} ${STRIP_H}`}
        preserveAspectRatio="none"
        className="sa-beat"
      >
        <path d={paths.none.join("")} className="sa-tick none" />
        <path d={paths.ok.join("")} className="sa-tick ok" />
        <path d={paths.bad.join("")} className="sa-tick bad" />
      </svg>
      <div className="lt-axis" aria-hidden>
        <span>hace 24 h</span>
        <span>18 h</span>
        <span>12 h</span>
        <span>6 h</span>
        <span>ahora</span>
      </div>
    </div>
  );
}

export function BeatCard({
  summary,
  bucketMin,
  lastSyncAt,
  lastOk,
  syncCount,
}: {
  summary: BeatSummary;
  bucketMin: number;
  lastSyncAt: Date | null;
  lastOk: boolean;
  syncCount: number;
}) {
  return (
    <section className="lt-card lt-rise" aria-labelledby="latido-h">
      <div className="lt-card-head flex-wrap">
        <h2 id="latido-h" className="cor-label">
          Latido de sincronización · 24 h
        </h2>
        <span className="cor-cap">{beatLine(summary)}</span>
      </div>
      <BeatStrip summary={summary} bucketMin={bucketMin} />
      <p className="cor-text text-[13px]">
        {lastSyncAt ? (
          <>
            Último sync <LocalTime iso={lastSyncAt.toISOString()} withDate /> (
            <RelativeTime iso={lastSyncAt.toISOString()} />)
            {!lastOk && <span className="lt-bad"> · el último envío no se guardó</span>}
            <span className="cor-muted">
              {" "}
              · {nf.format(summary.syncs)} en 24 h · {nf.format(syncCount)} en total
            </span>
          </>
        ) : (
          "Plania local aún no ha sincronizado."
        )}
      </p>
    </section>
  );
}

// ---------------------------------------------------------------------------
// Capas gratuitas
// ---------------------------------------------------------------------------

const WARN_PCT = 80;

function Ring({ pct, label }: { pct: number; label: string }) {
  const warn = pct >= WARN_PCT;
  const shown = Math.min(100, Math.max(0, pct));
  return (
    <svg role="img" aria-label={label} viewBox="0 0 64 64" className="sa-ring">
      <circle cx="32" cy="32" r="26" className="sa-ring-track" />
      {shown > 0 && (
        <circle
          cx="32"
          cy="32"
          r="26"
          pathLength={100}
          strokeDasharray={`${Math.max(shown, 1.5)} 100`}
          transform="rotate(-90 32 32)"
          className={warn ? "sa-ring-fill warn" : "sa-ring-fill"}
        />
      )}
      <text x="32" y="37" textAnchor="middle" className={warn ? "sa-ring-text warn" : "sa-ring-text"}>
        {pctLabel(pct).replace(" ", "")}
      </text>
    </svg>
  );
}

/** Headroom rows, already ordered closest to the limit first. */
export function Gauges({ rows }: { rows: Headroom[] }) {
  return (
    <ul className="sa-gauges">
      {rows.map((h, i) => {
        const pct = usedPct(h);
        const warn = pct >= WARN_PCT;
        return (
          <li key={h.label} className={warn ? "lt-card you lt-rise sa-gauge" : "lt-card lt-rise sa-gauge"} style={{ "--i": i } as CSSProperties}>
            <Ring pct={pct} label={`${h.label}: ${pctLabel(pct)} del plan gratuito`} />
            <div className="flex min-w-0 flex-col gap-1">
              <h3 className={warn ? "cor-label amber" : "cor-label"}>{h.label}</h3>
              <span className="font-medium tabular-nums">
                {formatAmount(h.used, h.unit)} de {formatAmount(h.limit, h.unit)}
              </span>
              <span className="cor-body text-[13px]">{h.note}</span>
            </div>
          </li>
        );
      })}
    </ul>
  );
}

const DOOR_LABELS: Record<DoorHits["door"], string> = { sync: "sync", mcp: "MCP", ideas: "ideas" };

/** The smaller numbers of the old Uso page: ideas today, refused requests, rows per table. */
export function UsageFacts({
  ideasUsed,
  ideasLimit,
  ideasResetAt,
  hits,
  rows,
}: {
  ideasUsed: number;
  ideasLimit: number;
  ideasResetAt: Date | null;
  hits: DoorHits[];
  rows: { table: string; count: number }[];
}) {
  const ideasPct = ideasLimit > 0 ? Math.min(1, ideasUsed / ideasLimit) : 0;
  return (
    <div className="flex flex-col gap-3">
      <div className="flex flex-col gap-1.5">
        <div className="flex flex-wrap items-baseline justify-between gap-x-3 text-[13px]">
          <span className="cor-body">Ideas en la ventana de 24 h</span>
          <span className="tabular-nums">
            {nf.format(ideasUsed)} de {nf.format(ideasLimit)}
            {ideasResetAt && (
              <span className="cor-muted">
                {" "}
                · se reinicia <LocalTime iso={ideasResetAt.toISOString()} withDate />
              </span>
            )}
          </span>
        </div>
        <div
          className={ideasPct >= WARN_PCT / 100 ? "lt-meter warn" : "lt-meter"}
          role="meter"
          aria-label="Ideas usadas en 24 h"
          aria-valuemin={0}
          aria-valuemax={ideasLimit}
          aria-valuenow={ideasUsed}
        >
          <span style={{ transform: `scaleX(${ideasPct})` }} />
        </div>
      </div>
      <p className="cor-body text-[13px]">
        Rechazadas por límite en la ventana abierta:{" "}
        {hits.map((h, i) => (
          <span key={h.door}>
            {i > 0 && " · "}
            {DOOR_LABELS[h.door]} <span className={h.rejected > 0 ? "cor-amber tabular-nums" : "tabular-nums"}>{nf.format(h.rejected)}</span>
          </span>
        ))}
        .
      </p>
      <details className="sa-details">
        <summary className="cor-cap">Filas por tabla</summary>
        <ul className="sa-rows">
          {rows.map((r) => (
            <li key={r.table}>
              <span className="lt-code">{r.table}</span>
              <span className="tabular-nums">{nf.format(r.count)}</span>
            </li>
          ))}
        </ul>
        <p className="cor-cap pt-2">La actividad se reemplaza en cada sync (máximo 300) y cada sync borra los contadores de límite vencidos.</p>
      </details>
    </div>
  );
}

// ---------------------------------------------------------------------------
// Velocidad
// ---------------------------------------------------------------------------

const RATING_WORD: Record<VitalRating, string> = { good: "bien", "needs-improvement": "mejorable", poor: "lento" };
const RATING_CLASS: Record<VitalRating, string> = { good: "lt-good", "needs-improvement": "cor-body", poor: "cor-amber" };

export function VitalTiles({ vitals }: { vitals: VitalSummary[] }) {
  const budget = (Object.entries(VITAL_BUDGET) as [VitalName, number][]).map(([metric, target]) => {
    const v = vitals.find((x) => x.metric === metric);
    return { metric, target, p75: v?.p75 ?? null };
  });
  return (
    <div className="flex flex-col gap-4">
      <ul className="sa-vitals">
        {vitals.map((v) => {
          const rating = rateVital(v.metric, v.p75);
          return (
            <li key={v.metric} className="sa-vital">
              <span className="cor-label">{v.metric}</span>
              {v.p75 == null || rating == null ? (
                <span className="cor-muted text-[13px]">sin muestras</span>
              ) : (
                <>
                  <span className="cor-figure text-[22px]">{formatVital(v.metric, v.p75)}</span>
                  <span className="cor-cap">
                    <span className={RATING_CLASS[rating]}>{RATING_WORD[rating]}</span> · {nf.format(v.samples)}{" "}
                    {v.samples === 1 ? "muestra" : "muestras"}
                  </span>
                </>
              )}
            </li>
          );
        })}
      </ul>
      <div className="flex flex-col gap-2.5">
        {budget.map((b) => {
          const ratio = b.p75 == null ? 0 : b.p75 / b.target;
          const over = ratio > 1;
          return (
            <div key={b.metric} className="sa-budget">
              <span className="cor-cap">{b.metric}</span>
              <div
                className={over ? "lt-meter warn" : "lt-meter"}
                role="meter"
                aria-label={`${b.metric} p75 frente al presupuesto de ${formatVital(b.metric, b.target)}`}
                aria-valuemin={0}
                aria-valuemax={b.target}
                aria-valuenow={b.p75 ?? 0}
                aria-valuetext={b.p75 == null ? "sin muestras" : `${formatVital(b.metric, b.p75)} de ${formatVital(b.metric, b.target)}`}
              >
                <span style={{ transform: `scaleX(${Math.min(1, ratio)})` }} />
              </div>
              <span className="text-right tabular-nums">
                {b.p75 == null ? "—" : formatVital(b.metric, b.p75)} <span className="cor-cap">/ {formatVital(b.metric, b.target)}</span>
              </span>
            </div>
          );
        })}
      </div>
      <p className="cor-cap">p75 de tus propias visitas (últimas 500 muestras). Presupuesto: LCP 1,2 s · INP 100 ms.</p>
    </div>
  );
}

// ---------------------------------------------------------------------------
// Registro
// ---------------------------------------------------------------------------

const WARN_KINDS = new Set<string>(["sign_in_failed", "sign_in_locked", "sync_rejected", "sync_schema_mismatch", "mcp_rejected"]);

export function AuditList({ rows }: { rows: AuditRow[] }) {
  if (rows.length === 0) return <p className="cor-text text-[13px]">Aún no hay nada en el registro.</p>;
  return (
    <div className="overflow-x-auto">
      <table className="sa-log">
        <thead>
          <tr>
            <th scope="col">Cuándo</th>
            <th scope="col">Qué pasó</th>
            <th scope="col">Detalle</th>
          </tr>
        </thead>
        <tbody>
          {rows.map((r) => (
            <tr key={r.id}>
              <td className="cor-cap whitespace-nowrap">
                <RelativeTime iso={r.at.toISOString()} />
              </td>
              <td className={WARN_KINDS.has(r.kind) ? "cor-amber" : undefined}>{AUDIT_LABELS[r.kind as AuditKind] ?? r.kind}</td>
              <td className="cor-cap break-all">{r.detail ?? ""}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

export const AUDIT_NOTE = `Guarda las últimas ${nf.format(AUDIT_MAX)} entradas. Nunca guarda contraseñas, códigos ni tokens: solo qué pasó y por qué puerta.`;
