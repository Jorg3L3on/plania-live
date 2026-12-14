import Link from "next/link";
import type { ProjectRow } from "@/server/screen-data";
import { furthestColumn, RAIL_LABELS } from "@/lib/rail";
import { cn } from "@/lib/utils";
import { Rail, RailHeader } from "./rail";
import { TeToca } from "./te-toca";

function NextKey({ project }: { project: ProjectRow }) {
  const key = project.data.rail.next_key;
  if (!key) return null;
  return (
    <span className="text-xs text-muted-foreground">
      sigue <span className="font-mono text-foreground/80">{key}</span>
    </span>
  );
}

function Paused() {
  return (
    <span className="inline-flex shrink-0 items-center rounded-full px-3 py-1 text-xs font-medium text-muted-foreground ring-1 ring-border">
      En pausa
    </span>
  );
}

/** Wide screens: one row per project with the seven columns. */
function ProjectTable({ projects }: { projects: ProjectRow[] }) {
  return (
    <div className="hidden md:block">
      <div className="grid grid-cols-[minmax(12rem,1fr)_minmax(28rem,2fr)_8rem] items-end gap-6 border-b px-4 pb-2">
        <span className="text-[11px] font-medium text-muted-foreground">Proyecto</span>
        <RailHeader />
        <span />
      </div>
      <ul>
        {projects.map((p) => {
          const paused = p.paused || p.data.rail.paused;
          return (
            <li
              key={p.slug}
              className={cn(
                "grid grid-cols-[minmax(12rem,1fr)_minmax(28rem,2fr)_8rem] items-center gap-6 border-b px-4 py-3",
                paused && "opacity-45",
              )}
            >
              <div className="flex min-w-0 flex-col">
                <Link href={`/p/${p.slug}`} className="truncate font-medium hover:underline">
                  {p.title}
                </Link>
                <NextKey project={p} />
              </div>
              <Rail columns={p.data.rail.columns} dimmed={paused} />
              <div className="flex justify-end">
                {paused ? <Paused /> : <TeToca teToca={p.data.te_toca} projectTitle={p.title} />}
              </div>
            </li>
          );
        })}
      </ul>
    </div>
  );
}

/** Phones: the seven columns don't fit, so each project is a card with its furthest column. */
function ProjectCards({ projects }: { projects: ProjectRow[] }) {
  return (
    <ul className="flex flex-col gap-3 md:hidden">
      {projects.map((p) => {
        const paused = p.paused || p.data.rail.paused;
        const furthest = furthestColumn(p.data.rail.columns);
        const col = furthest ? p.data.rail.columns[furthest] : null;
        return (
          <li key={p.slug} className={cn("rounded-xl border bg-card p-4", paused && "opacity-45")}>
            <div className="flex items-start justify-between gap-3">
              <div className="flex min-w-0 flex-col">
                <Link href={`/p/${p.slug}`} className="truncate font-medium hover:underline">
                  {p.title}
                </Link>
                <NextKey project={p} />
              </div>
              {paused ? <Paused /> : <TeToca teToca={p.data.te_toca} projectTitle={p.title} />}
            </div>
            {furthest && col && (
              <p className="mt-3 flex items-center gap-2 text-sm">
                <span
                  aria-hidden
                  className={cn(
                    "size-2.5 rounded-full",
                    col.in_progress && !paused ? "bg-in-progress shadow-[0_0_0_3px] shadow-in-progress/25" : "bg-foreground/70",
                  )}
                />
                <span className={cn(col.in_progress && !paused ? "text-in-progress" : "text-foreground/80")}>
                  {RAIL_LABELS[furthest]}
                </span>
                {col.count > 0 && <span className="text-muted-foreground tabular-nums">· {col.count}</span>}
              </p>
            )}
          </li>
        );
      })}
    </ul>
  );
}

export function ProjectList({ projects }: { projects: ProjectRow[] }) {
  if (projects.length === 0) {
    return <p className="rounded-xl border border-dashed p-6 text-sm text-muted-foreground">Plania no tiene proyectos.</p>;
  }
  return (
    <>
      <ProjectTable projects={projects} />
      <ProjectCards projects={projects} />
    </>
  );
}
