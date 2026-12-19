"use client";

import Link from "next/link";
import { useState } from "react";
import { TONE_LABELS, groupByDay, toneOf, type Tone } from "@/lib/insight";
import { useNow } from "./clock";
import { LocalTime } from "./local-time";
import { useLastSeen } from "./seen";

export type FeedRow = { id: number; slug: string; at: string; kind: string; line: string };

const TONES: Tone[] = ["toca", "agent", "pr", "idea", "done", "other"];

/**
 * One line per event, newest first: a mono time and a sentence, amber only when it is about something waiting on the
 * owner. With `filters` the kinds become small tabs; with `byDay` the lines are grouped under «Hoy», «Ayer» and the
 * date («Hoy» in a flat glass card with `boxToday`). Lines newer than the last visit have their time in the accent.
 * The card around the feed, and its heading, belong to the page.
 */
export function ActivityFeed({
  rows,
  titles,
  filters = false,
  byDay = false,
  boxToday = false,
  empty = "Sin actividad reciente.",
}: {
  rows: FeedRow[];
  /** slug → title; when given, each line names (and links) its project. */
  titles?: Record<string, string>;
  filters?: boolean;
  byDay?: boolean;
  /** With `byDay`: today's lines sit in a small flat glass card, earlier days stay unboxed (the Ideas page). */
  boxToday?: boolean;
  empty?: string;
}) {
  const [only, setOnly] = useState<Tone | null>(null);
  const now = useNow(60_000);
  const seen = useLastSeen();
  if (rows.length === 0) return <p className="lt-cap">{empty}</p>;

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
        <div className="lt-mini-tabs" role="group" aria-label="Filtrar actividad">
          <button type="button" className="cor-tab" aria-pressed={only === null} onClick={() => setOnly(null)}>
            Todo<span className="lt-sr"> ({rows.length})</span>
          </button>
          {TONES.filter((t) => counts.has(t)).map((t) => (
            <button key={t} type="button" className="cor-tab" aria-pressed={only === t} onClick={() => setOnly(only === t ? null : t)}>
              {TONE_LABELS[t]}
              <span className="lt-sr"> ({counts.get(t)})</span>
            </button>
          ))}
        </div>
      )}
      {shown.length === 0 && <p className="lt-cap">Nada de este tipo.</p>}
      {groups.map((g) => {
        const boxed = boxToday && g.label === "Hoy";
        const Group = g.label ? "section" : "div";
        return (
          <Group key={g.label || "all"} className={g.label ? (boxed ? "lt-feed-day lt-glass flat" : "lt-feed-day") : "lt-feed-all"} aria-label={g.label || undefined}>
            {g.label && <h3 className="cor-label">{g.label}</h3>}
            <ul className="lt-feed-lines">
              {g.rows.map((a) => {
                const fresh = seen !== null && a.date.getTime() > seen;
                return (
                  <li key={a.id} className={fresh ? "new" : undefined}>
                    <span className="lt-feed-time">
                      <LocalTime iso={a.date.toISOString()} withDate={!g.label} />
                      {fresh && <span className="lt-sr"> (nuevo)</span>}
                    </span>
                    <span className={a.tone === "toca" ? "lt-feed-line toca" : "lt-feed-line"}>
                      {a.line}
                      {titles && (
                        <>
                          {" "}
                          <Link href={`/p/${a.slug}`} className="lt-feed-project">
                            · {titles[a.slug] ?? a.slug}
                          </Link>
                        </>
                      )}
                    </span>
                  </li>
                );
              })}
            </ul>
          </Group>
        );
      })}
    </div>
  );
}
