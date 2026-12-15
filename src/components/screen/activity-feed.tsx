import Link from "next/link";
import type { ActivityRow } from "@/server/screen-data";
import { RelativeTime } from "./local-time";

/** One line per event, newest first, with relative time («hace 3 min»). */
export function ActivityFeed({
  rows,
  titles,
  empty = "Sin actividad reciente.",
}: {
  rows: ActivityRow[];
  /** slug → title; when given, each line names (and links) its project. */
  titles?: Map<string, string>;
  empty?: string;
}) {
  if (rows.length === 0) return <p className="text-sm text-muted-foreground">{empty}</p>;
  return (
    <ul className="divide-y">
      {rows.map((a) => (
        <li key={a.id} className="flex items-baseline gap-3 py-2 text-sm">
          <span className="w-20 shrink-0 text-xs text-muted-foreground tabular-nums">
            <RelativeTime iso={a.at.toISOString()} />
          </span>
          <span className="min-w-0 flex-1 break-words">
            {titles && (
              <Link href={`/p/${a.projectSlug}`} className="mr-2 font-medium hover:underline">
                {titles.get(a.projectSlug) ?? a.projectSlug}
              </Link>
            )}
            {a.line}
          </span>
        </li>
      ))}
    </ul>
  );
}
