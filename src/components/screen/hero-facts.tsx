"use client";

import { formatWhen } from "@/lib/freshness";
import { briefingOf, briefingWord, pulseOf, todayCount, type Tone } from "@/lib/insight";
import { useNow } from "./clock";
import { useLastSeen } from "./seen";

/** The feed as the browser needs it: when, and what kind of line. */
export type Fact = { at: number; kind: string; line: string; slug: string };
const asActivity = (rows: Fact[]) => rows.map((r) => ({ at: new Date(r.at), kind: r.kind, line: r.line, projectSlug: r.slug }));

/** «Desde tu última visita · 18:20» and what moved since, counted from the feed. Nothing on a first visit. */
export function Briefing({ rows }: { rows: Fact[] }) {
  const since = useLastSeen();
  const now = useNow(60_000);
  if (since === null || now === null || now - since < 2 * 60_000) return <p className="lt-chips" aria-hidden />;
  const brief = briefingOf(asActivity(rows), since);
  return (
    <p className="lt-chips lt-rise" style={{ "--i": 2 } as React.CSSProperties}>
      <span className="cor-label violet">Desde tu última visita · {formatWhen(new Date(since), now)}</span>
      {brief.length === 0 ? (
        <span className="lt-chip">nada nuevo</span>
      ) : (
        brief.slice(0, 4).map((b) => (
          <span key={b.tone} className="lt-chip">
            {briefingWord(b)}
          </span>
        ))
      )}
    </p>
  );
}

/** The small line under a total: how many feed lines of that kind today, in the viewer's day. */
export function TodayDelta({ rows, tone, good = false }: { rows: Fact[]; tone: Tone; good?: boolean }) {
  const now = useNow(60_000);
  if (now === null) return <>&nbsp;</>;
  const n = todayCount(asActivity(rows), tone, now, new Date(now).getTimezoneOffset());
  if (n === 0) return <>sin cambios hoy</>;
  return <span className={good ? "lt-good" : "lt-up"}>+{n} hoy</span>;
}

const hourLabel = (ms: number) => `${new Intl.DateTimeFormat("es", { hour: "numeric", hour12: false }).format(ms)} h`;

/** The last 24 hours of the feed, one bar an hour. The same numbers are in the label for a screen reader. */
export function PulseChart({ rows }: { rows: Fact[] }) {
  const now = useNow(60_000);
  if (now === null) {
    return (
      <>
        <div className="lt-card-head">
          <h2 className="cor-label">Pulso de 24 h</h2>
        </div>
        <div className="lt-bars dense" aria-hidden />
        <div className="lt-axis" aria-hidden>
          <span>&nbsp;</span>
        </div>
      </>
    );
  }
  const pulse = pulseOf(asActivity(rows), now);
  const max = Math.max(1, ...pulse.hours);
  const peakAt = pulse.peakHour === null ? null : hourLabel(pulse.startMs + pulse.peakHour * 3_600_000);
  const summary = pulse.total === 0 ? "sin eventos" : `${pulse.total} ${pulse.total === 1 ? "evento" : "eventos"} · pico a las ${peakAt}`;
  return (
    <>
      <div className="lt-card-head">
        <h2 className="cor-label">Pulso de 24 h</h2>
        <span className="cor-cap">{summary}</span>
      </div>
      <div className="lt-bars dense" role="img" aria-label={`Actividad por hora en las últimas 24 horas: ${summary}.`}>
        {pulse.hours.map((v, i) => (
          <span
            key={i}
            className={v > 0 ? (i === pulse.peakHour ? "on top" : "on") : undefined}
            style={{ height: v > 0 ? `${Math.max(12, (v / max) * 100)}%` : undefined, "--i": i } as React.CSSProperties}
            title={v > 0 ? `${hourLabel(pulse.startMs + i * 3_600_000)}: ${v}` : undefined}
          />
        ))}
      </div>
      <div className="lt-axis" aria-hidden>
        <span>{hourLabel(pulse.startMs)} ayer</span>
        <span>{hourLabel(pulse.startMs + 8 * 3_600_000)}</span>
        <span>{hourLabel(pulse.startMs + 16 * 3_600_000)}</span>
        <span>ahora</span>
      </div>
    </>
  );
}
