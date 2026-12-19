"use client";

import type { CSSProperties } from "react";
import { clockDate, photoAge, ringOf, stripOf } from "@/lib/corriente-view";
import { formatHourMinute, formatWhen } from "@/lib/freshness";
import { briefingOf, briefingWord, pulseOf, todayCount, type Tone } from "@/lib/insight";
import { useNow } from "./clock";
import { useLastSeen } from "./seen";

/** The feed as the browser needs it: when, and what kind of line. */
export type Fact = { at: number; kind: string; line: string; slug: string };
const asActivity = (rows: Fact[]) => rows.map((r) => ({ at: new Date(r.at), kind: r.kind, line: r.line, projectSlug: r.slug }));
const plural = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`;

/** «Desde tu visita de las 18:20: 3 pasos de agentes · 1 PR». One quiet line; nothing on a first visit. */
export function Briefing({ rows }: { rows: Fact[] }) {
  const since = useLastSeen();
  const now = useNow(60_000);
  if (since === null || now === null || now - since < 2 * 60_000) return null;
  const brief = briefingOf(asActivity(rows), since);
  return (
    <p className="lt-cap lt-brief">
      Desde tu visita de {formatWhen(new Date(since), now)}: {brief.length === 0 ? "nada nuevo" : brief.slice(0, 3).map(briefingWord).join(" · ")}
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

const R = 36;
const ARC = 2 * Math.PI * R;

/**
 * The ring: the last 24 hours' events in its middle, an arc as long as the share of hours that had any, and beside it
 * the short facts: agents at work, what waits on the owner (amber), open PRs, what got done today.
 */
export function PulseRing({ rows, running, waiting, prs }: { rows: Fact[]; running: number; waiting: number; prs: number }) {
  const now = useNow(60_000);
  const ring = now === null ? null : ringOf(pulseOf(asActivity(rows), now).hours);
  const done = now === null ? null : todayCount(asActivity(rows), "done", now, new Date(now).getTimezoneOffset());
  const label = ring
    ? `${plural(ring.total, "evento", "eventos")} en 24 horas, con actividad en ${ring.activeHours} de 24 horas`
    : "Eventos en 24 horas";
  return (
    <div className="lt-ring-row">
      <svg className="lt-gauge" role="img" aria-label={label} width="96" height="96" viewBox="0 0 96 96">
        <circle className="tick" cx="48" cy="48" r="45" />
        <circle className="base" cx="48" cy="48" r={R} />
        {ring && ring.fraction > 0 && (
          <circle className="arc" cx="48" cy="48" r={R} strokeDasharray={`${(ring.fraction * ARC).toFixed(1)} ${ARC.toFixed(1)}`} transform="rotate(-90 48 48)" />
        )}
        <text className="n" x="48" y="50" textAnchor="middle">
          {ring ? ring.total : "–"}
        </text>
        <text className="u" x="48" y="64" textAnchor="middle">
          EVENTOS
        </text>
      </svg>
      <div className="lt-ring-facts">
        <b>{running === 0 ? "Ningún agente en marcha" : plural(running, "agente en marcha", "agentes en marcha")}</b>
        {waiting > 0 ? <span className="cor-amber">{plural(waiting, "cosa te espera", "cosas te esperan")}</span> : <span className="lt-cap">Nada te espera</span>}
        <span className="lt-cap">{plural(prs, "PR en revisión", "PRs en revisión")}</span>
        <span className="lt-cap lt-mono">{done === null ? " " : plural(done, "hecho hoy", "hechos hoy")}</span>
      </div>
    </div>
  );
}

const hourLabel = (ms: number) => formatHourMinute(new Date(ms));

/** The last 24 hours of the feed as twelve two-hour bars. The same numbers are in the label for a screen reader. */
export function PulseStrip({ rows }: { rows: Fact[] }) {
  const now = useNow(60_000);
  const pulse = now === null ? null : pulseOf(asActivity(rows), now);
  const strip = pulse ? stripOf(pulse.hours) : null;
  const peakAt = pulse && strip?.peak != null ? hourLabel(pulse.startMs + strip.peak * 2 * 3_600_000) : null;
  const summary = !strip || strip.total === 0 ? "sin eventos" : `${plural(strip.total, "evento", "eventos")}, pico a las ${peakAt}`;
  return (
    <div className="lt-strip-wrap">
      <div className="lt-strip" role="img" aria-label={`Actividad por tramos de dos horas en las últimas 24 horas: ${summary}.`}>
        {(strip?.bars ?? Array.from({ length: 12 }, () => null)).map((b, i) => (
          <span
            key={i}
            className={b && b.value > 0 ? "on" : undefined}
            style={{ height: `${b?.height ?? 10}%`, opacity: b && b.value > 0 ? b.opacity : undefined, "--i": i } as CSSProperties}
          />
        ))}
      </div>
      <div className="lt-axis" aria-hidden>
        <span>Pulso 24 h</span>
        <span>{peakAt ? `pico ${peakAt}` : " "}</span>
        <span>ahora</span>
      </div>
    </div>
  );
}

/** The large local clock, the date and how old the photo from Plania is. Blank on the server, so nothing mismatches. */
export function HomeClock({ syncAt }: { syncAt: number | null }) {
  const now = useNow(1000);
  const age = now === null ? null : photoAge(syncAt, now);
  return (
    <div className="lt-clock-big">
      <p className="cor-figure big">{now === null ? " " : <time dateTime={new Date(now).toISOString()}>{formatHourMinute(new Date(now))}</time>}</p>
      <p className="lt-cap">{now === null ? " " : [clockDate(now), age].filter(Boolean).join(" · ")}</p>
    </div>
  );
}
