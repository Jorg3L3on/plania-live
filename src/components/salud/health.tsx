import { LocalTime, RelativeTime } from "@/components/screen/local-time";
import {
  auditTone,
  beatLabel,
  beatRuns,
  beatVerdict,
  formatAmount,
  formatVital,
  HEADROOM_WARN_PCT,
  pctLabel,
  rateVital,
  usedPct,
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

/** The ring (syncs stored in 24 h; its arc is the share of buckets that had one) and the beat in words beside it. */
export function BeatGauge({
  summary,
  bucketMin,
  lastSyncAt,
  lastOk,
}: {
  summary: BeatSummary;
  bucketMin: number;
  lastSyncAt: Date | null;
  lastOk: boolean;
}) {
  const verdict = beatVerdict(summary, bucketMin);
  const share = summary.total > 0 ? (summary.beaten / summary.total) * 100 : 0;
  const tone = lastSyncAt && !lastOk ? "bad" : "good";
  return (
    <div className="sa-beat-head">
      <svg role="img" aria-label={`${nf.format(summary.syncs)} sincronizaciones en 24 horas`} viewBox="0 0 96 96" className="sa-ring">
        <circle cx="48" cy="48" r="45" className="sa-ring-dots" />
        <circle cx="48" cy="48" r="36" className="sa-ring-track" />
        {share > 0 && (
          <circle
            cx="48"
            cy="48"
            r="36"
            pathLength={100}
            strokeDasharray={share >= 100 ? undefined : `${Math.max(share, 1.5)} 100`}
            transform="rotate(-90 48 48)"
            className={`sa-ring-fill ${tone}`}
          />
        )}
        <text x="48" y="50" textAnchor="middle" className="sa-ring-n">
          {nf.format(summary.syncs)}
        </text>
        <text x="48" y="64" textAnchor="middle" className="sa-ring-unit">
          SYNCS
        </text>
      </svg>
      <div className="sa-beat-words">
        <b>{verdict.title}</b>
        <span className={summary.rejected > 0 ? "sa-beat-refused lt-bad" : "sa-beat-refused lt-good"}>{verdict.refused}</span>
        {lastSyncAt ? (
          <span className="lt-cap">
            último <LocalTime iso={lastSyncAt.toISOString()} withDate />
            {!lastOk && <span className="lt-bad"> · el último envío no se guardó</span>}
          </span>
        ) : (
          <span className="lt-cap">Plania local aún no ha sincronizado.</span>
        )}
      </div>
    </div>
  );
}

/** The last 24 h as one strip: a bar per stretch with stored syncs, red where one was refused, a thin line for gaps. */
export function BeatStrip({ summary, bucketMin }: { summary: BeatSummary; bucketMin: number }) {
  const runs = beatRuns(summary.ticks);
  const total = summary.ticks.length || 1;
  return (
    <div className="sa-strip-wrap">
      <div role="img" aria-label={beatLabel(summary, bucketMin)} className="sa-strip">
        {runs.map((r, i) => (
          <span
            key={r.start}
            className={`sa-run ${r.state}${i === runs.length - 1 ? " now" : ""}`}
            style={{ left: `${(r.start / total) * 100}%`, width: `${(r.length / total) * 100}%` }}
          />
        ))}
      </div>
      <div className="lt-axis" aria-hidden>
        <span>hace 24 h</span>
        <span>12 h</span>
        <span>ahora</span>
      </div>
    </div>
  );
}

// ---------------------------------------------------------------------------
// Capas gratuitas
// ---------------------------------------------------------------------------

/** Headroom rows, already ordered closest to the limit first: name, a thin meter, the share in mono. */
export function Gauges({ rows }: { rows: Headroom[] }) {
  return (
    <ul className="sa-gauges">
      {rows.map((h) => {
        const pct = usedPct(h);
        const warn = pct >= HEADROOM_WARN_PCT;
        return (
          <li key={h.label} className={warn ? "sa-gauge warn" : "sa-gauge"}>
            <span className="sa-gauge-name">{warn ? <b>{h.label}</b> : h.label}</span>
            <span
              className={warn ? "lt-meter warn sa-meter" : "lt-meter sa-meter"}
              role="meter"
              aria-label={h.label}
              aria-valuemin={0}
              aria-valuemax={100}
              aria-valuenow={Math.min(100, Math.round(pct))}
              aria-valuetext={`${pctLabel(pct)} del plan gratuito: ${formatAmount(h.used, h.unit)} de ${formatAmount(h.limit, h.unit)}`}
            >
              <span style={{ transform: `scaleX(${Math.min(1, pct / 100)})` }} />
            </span>
            <span className="sa-gauge-pct" aria-hidden>
              {pctLabel(pct)}
            </span>
          </li>
        );
      })}
    </ul>
  );
}

const DOOR_LABELS: Record<DoorHits["door"], string> = { sync: "sync", mcp: "MCP", ideas: "ideas" };

/** The hero's footer: ideas in the window, syncs and rows, then the smaller numbers behind «Detalles». */
export function UsageFacts({
  ideasUsed,
  ideasLimit,
  ideasResetAt,
  syncCount,
  hits,
  rows,
  checkedOn,
}: {
  ideasUsed: number;
  ideasLimit: number;
  ideasResetAt: Date | null;
  syncCount: number;
  hits: DoorHits[];
  rows: { table: string; count: number }[];
  checkedOn: string;
}) {
  const refused = hits.reduce((n, h) => n + h.rejected, 0);
  const totalRows = rows.reduce((n, r) => n + r.count, 0);
  return (
    <div className="sa-foot">
      <div className="sa-facts lt-cap">
        <span>
          <b>
            {nf.format(ideasUsed)} / {nf.format(ideasLimit)}
          </b>{" "}
          ideas en 24 h
        </span>
        <span>
          <b>{nf.format(syncCount)}</b> syncs en total
        </span>
        <span>
          <b>{nf.format(totalRows)}</b> filas en la base
        </span>
        {refused > 0 && (
          <span>
            <b className="lt-bad">{nf.format(refused)}</b> rechazadas por límite
          </span>
        )}
        <span className="cor-muted">Solo ve lo que Light registra: /api/sync y la base.</span>
      </div>
      <details className="sa-details">
        <summary className="cor-cap">Detalles</summary>
        <div className="sa-details-body lt-cap">
          {ideasResetAt && (
            <p>
              La ventana de ideas se reinicia <LocalTime iso={ideasResetAt.toISOString()} withDate />.
            </p>
          )}
          <p>
            Rechazadas por límite en la ventana abierta:{" "}
            {hits.map((h, i) => (
              <span key={h.door}>
                {i > 0 && " · "}
                {DOOR_LABELS[h.door]} <span className={h.rejected > 0 ? "lt-bad sa-num" : "sa-num"}>{nf.format(h.rejected)}</span>
              </span>
            ))}
            .
          </p>
          <ul className="sa-rows" aria-label="Filas por tabla">
            {rows.map((r) => (
              <li key={r.table}>
                <span className="lt-code">{r.table}</span>
                <span className="sa-num">{nf.format(r.count)}</span>
              </li>
            ))}
          </ul>
          <p className="cor-muted">
            La actividad se reemplaza en cada sync (máximo 300) y cada sync borra los contadores de límite vencidos. Cifras de
            Vercel Hobby y Neon Free consultadas el {checkedOn} en su documentación.
          </p>
        </div>
      </details>
    </div>
  );
}

// ---------------------------------------------------------------------------
// Velocidad
// ---------------------------------------------------------------------------

const SHOWN_VITALS: VitalName[] = ["LCP", "INP", "CLS"];
const RATING_WORD: Record<VitalRating, string | null> = { good: null, "needs-improvement": "mejorable", poor: "lento" };

/** p75 of the owner's own visits as three thin numerals; a word only when one is not good. */
export function VitalFigures({ vitals }: { vitals: VitalSummary[] }) {
  return (
    <dl className="sa-vitals">
      {SHOWN_VITALS.map((metric) => {
        const v = vitals.find((x) => x.metric === metric);
        const p75 = v?.p75 ?? null;
        const rating = rateVital(metric, p75);
        const word = rating ? RATING_WORD[rating] : null;
        return (
          <div key={metric}>
            <dt className="lt-cap">
              {metric}
              {word && <span className={rating === "poor" ? "lt-bad" : undefined}> · {word}</span>}
            </dt>
            <dd className="cor-figure">
              {p75 == null ? (
                <>
                  <span aria-hidden>—</span>
                  <span className="lt-sr">sin muestras</span>
                </>
              ) : (
                formatVital(metric, p75)
              )}
            </dd>
          </div>
        );
      })}
    </dl>
  );
}

// ---------------------------------------------------------------------------
// Registro
// ---------------------------------------------------------------------------

/** One row per entry: when, the kind as stored (mono), what it means and its short detail. */
export function AuditList({ rows }: { rows: AuditRow[] }) {
  if (rows.length === 0) return <p className="lt-cap">Aún no hay nada en el registro.</p>;
  return (
    <ul className="sa-log">
      {rows.map((r) => {
        const tone = auditTone(r.kind);
        return (
          <li key={r.id}>
            <span className="sa-log-when">
              <RelativeTime iso={r.at.toISOString()} />
            </span>
            <span className={tone ? `sa-log-kind lt-${tone}` : "sa-log-kind"}>{r.kind}</span>
            <span className="sa-log-what">
              {AUDIT_LABELS[r.kind as AuditKind] ?? r.kind}
              {r.detail && <span className="cor-muted"> · {r.detail}</span>}
            </span>
          </li>
        );
      })}
    </ul>
  );
}

export const AUDIT_NOTE = `Guarda las últimas ${nf.format(AUDIT_MAX)} entradas. Nunca guarda contraseñas, códigos ni tokens: solo qué pasó y por qué puerta.`;
