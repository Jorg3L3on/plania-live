import { RAIL_COLUMNS } from "@/contract/light-contract";
import { furthestColumn, RAIL_LABELS, type RailColumns } from "@/lib/rail";
import { cn } from "@/lib/utils";

/** Column headers, aligned with <Rail> on wide screens. */
export function RailHeader() {
  return (
    <div className="grid grid-cols-7">
      {RAIL_COLUMNS.map((c) => (
        <span key={c} className="truncate px-0.5 text-center text-[11px] font-medium text-muted-foreground" title={RAIL_LABELS[c]}>
          {RAIL_LABELS[c]}
        </span>
      ))}
    </div>
  );
}

/**
 * The seven columns of one project: a dot per column (filled when it holds something, purple
 * and glowing when in progress), a line joining them up to the furthest one, and the count.
 */
export function Rail({ columns, dimmed = false }: { columns: RailColumns; dimmed?: boolean }) {
  const furthest = furthestColumn(columns);
  const furthestIdx = furthest ? RAIL_COLUMNS.indexOf(furthest) : -1;

  return (
    <ol className="grid grid-cols-7" aria-label="Columnas del proyecto">
      {RAIL_COLUMNS.map((c, i) => {
        const { count, in_progress } = columns[c];
        const reached = i <= furthestIdx;
        return (
          <li key={c} className="relative flex flex-col items-center gap-1 py-1">
            <span className="sr-only">
              {RAIL_LABELS[c]}: {count}
              {in_progress ? ", en curso" : ""}
            </span>
            {/* Line segments to the neighbours, behind the dot. */}
            {i > 0 && (
              <span
                aria-hidden
                className={cn(
                  "absolute top-[11px] left-0 h-px w-1/2",
                  reached && !dimmed ? "bg-foreground/35" : "bg-rail/60",
                )}
              />
            )}
            {i < RAIL_COLUMNS.length - 1 && (
              <span
                aria-hidden
                className={cn(
                  "absolute top-[11px] right-0 h-px w-1/2",
                  i < furthestIdx && !dimmed ? "bg-foreground/35" : "bg-rail/60",
                )}
              />
            )}
            <span
              aria-hidden
              className={cn(
                "relative z-10 mt-1 size-3 rounded-full border-2",
                in_progress && !dimmed
                  ? "border-in-progress bg-in-progress shadow-[0_0_0_4px] shadow-in-progress/25"
                  : count > 0
                    ? "border-foreground/70 bg-foreground/70"
                    : "border-rail bg-background",
              )}
            />
            <span
              aria-hidden
              className={cn(
                "text-xs tabular-nums",
                in_progress && !dimmed ? "font-semibold text-in-progress" : count > 0 ? "text-foreground/80" : "text-muted-foreground/40",
              )}
            >
              {count > 0 ? count : "·"}
            </span>
          </li>
        );
      })}
    </ol>
  );
}
