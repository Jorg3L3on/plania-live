"use client";

import Link from "next/link";
import { useState } from "react";
import { TONE_LABELS, groupByDay, toneOf, type Tone } from "@/lib/insight";
import { useNow } from "./clock";
import { ShortAge } from "./local-time";
import { useLastSeen } from "./seen";

export type FeedRow = { id: number; slug: string; at: string; kind: string; line: string };

const TONES: Tone[] = ["toca", "agent", "pr", "idea", "done", "other"];

/**
 * One line per event, newest first: a mark for what kind it is, the project, the line, how long ago. With `filters`
 * the kinds become chips; with `byDay` the lines are grouped under «Hoy», «Ayer» and the date. Lines newer than the
 * last visit are tinted.
 */
export function ActivityFeed({
  rows,
  titles,
  filters = false,
  byDay = false,
  empty = "Sin actividad reciente.",
}: {
  rows: FeedRow[];
  /** slug → title; when given, each line names (and links) its project. */
  titles?: Record<string, string>;
  filters?: boolean;
  byDay?: boolean;
  empty?: string;
}) {
  const [only, setOnly] = useState<Tone | null>(null);
  const now = useNow(60_000);
  const seen = useLastSeen();
  if (rows.length === 0) return <p className="cor-text py-3">{empty}</p>;

  const toned = rows.map((r) => ({ ...r, tone: toneOf(r), date: new Date(r.at) }));
  const counts = new Map<Tone, number>();
  for (const r of toned) counts.set(r.tone, (counts.get(r.tone) ?? 0) + 1);
  const shown = only ? toned.filter((r) => r.tone === only) : toned;
  const groups =
    byDay && now !== null
      ? groupByDay(
          shown.map((r) => ({ ...r, at: r.date })),
          now,
          new Date(now).getTimezoneOffset(),
        )
      : [{ label: "", rows: shown.map((r) => ({ ...r, at: r.date })) }];

  return (
    <div className="lt-feed">
      {filters && counts.size > 1 && (
        <div className="lt-filters mb-2" role="group" aria-label="Filtrar actividad">
          <button type="button" className="lt-filter" aria-pressed={only === null} onClick={() => setOnly(null)}>
            Todo<span>{rows.length}</span>
          </button>
          {TONES.filter((t) => counts.has(t)).map((t) => (
            <button key={t} type="button" className="lt-filter" aria-pressed={only === t} onClick={() => setOnly(only === t ? null : t)}>
              {TONE_LABELS[t]}
              <span>{counts.get(t)}</span>
            </button>
          ))}
        </div>
      )}
      {groups.map((g) => (
        <div key={g.label} className="lt-feed">
          {g.label && <h3 className="cor-label lt-day">{g.label}</h3>}
          {g.rows.map((a) => (
            <div key={a.id} className={`lt-feed-row${seen !== null && a.date.getTime() > seen ? " new" : ""}`}>
              <span aria-hidden className={`lt-mark ${a.tone}`} />
              <span>
                {titles && (
                  <Link href={`/p/${a.slug}`} className="mr-1.5 hover:underline">
                    <b>{titles[a.slug] ?? a.slug}</b>
                  </Link>
                )}
                {a.line}
              </span>
              <span className="cor-cap">
                <ShortAge iso={a.date.toISOString()} />
              </span>
            </div>
          ))}
        </div>
      ))}
    </div>
  );
}
