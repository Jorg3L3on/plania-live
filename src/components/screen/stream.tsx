import Link from "next/link";
import type { CSSProperties } from "react";
import { RAIL_COLUMNS, type ProjectData } from "@/contract/light-contract";
import { RAIL_LABELS, type RailColumn } from "@/lib/rail";
import type { ProjectRow } from "@/server/screen-data";
import { Logo } from "./logo";

// Plania's La corriente (plania/ui/src/components/corriente/stream.tsx), read-only: one lane per project across the
// seven stages with the light flowing through it. A violet dot per piece of work waiting in its stage (a count when
// there are many), a white haloed dot where an agent works, an amber rhombus where something waits on the owner. A
// paused lane is dark; Light never resumes it (that is Plania's), so it only says so.

type Running = ProjectData["running"][number];
type TeTocaItem = ProjectData["te_toca"]["items"][number];

const MAX_DOTS = 3;
// Each lane breathes at its own speed so the stream never moves in lockstep.
const SPEEDS = [7, 9, 6, 5.5, 8, 6.5, 10, 7.5];

/** What the owner does with each kind of thing that waits on them, as Plania words it. */
export const TE_TOCA_VERBS: Record<TeTocaItem["kind"], string> = {
  question: "Responder",
  plan: "Aprobar plan",
  delivery: "Aceptar",
  step: "Hacer un paso",
};

type Pace = "live" | "still" | "off";

export type LaneView = {
  slug: string;
  title: string;
  paused: boolean;
  pace: Pace;
  caption: string;
  cells: Record<RailColumn, { count: number; agent: Running | null; moreAgents: number; you: TeTocaItem[] }>;
};

/** Pure: a project's snapshot drawn as a lane. Agents sit in the stages marked in progress, in order. */
export function laneOf(p: ProjectRow): LaneView {
  const { rail, running, te_toca } = p.data;
  const paused = p.paused || rail.paused;
  const live = RAIL_COLUMNS.filter((c) => rail.columns[c].in_progress);
  const cells = Object.fromEntries(
    RAIL_COLUMNS.map((c) => {
      const at = live.indexOf(c);
      const agent = at >= 0 ? (running[at] ?? null) : null;
      const moreAgents = at >= 0 && at === live.length - 1 ? Math.max(0, running.length - live.length) : 0;
      return [c, { count: rail.columns[c].count, agent, moreAgents, you: te_toca.items.filter((i) => i.column === c) }];
    }),
  ) as LaneView["cells"];
  const pace: Pace = paused ? "off" : running.length > 0 || live.length > 0 ? "live" : "still";
  const caption = paused
    ? "en pausa"
    : running[0]
      ? `${running[0].agent} trabaja en ${running[0].task_key}`
      : rail.next_key
        ? `sigue ${rail.next_key}`
        : p.headline || "sin siguiente paso";
  return { slug: p.slug, title: p.title, paused, pace, caption, cells };
}

function Cell({ lane, col }: { lane: LaneView; col: RailColumn }) {
  const { count, agent, moreAgents, you } = lane.cells[col];
  // The work an agent is on is drawn as the agent, not as a dot too.
  const dots = Math.max(0, count - (agent ? 1 : 0));
  const shown = agent || you.length ? Math.min(dots, 2) : dots;
  const href = `/p/${lane.slug}`;
  return (
    <div className="cor-cell" data-col={col}>
      {shown > MAX_DOTS ? (
        <span className="cor-cell-n" aria-label={`${shown} en ${RAIL_LABELS[col]}`}>
          <span aria-hidden className="cor-dot" />
          {shown}
        </span>
      ) : (
        Array.from({ length: shown }, (_, i) => <span key={i} aria-hidden className="cor-dot" />)
      )}
      {agent && (
        <Link href={href} className="cor-tag-link">
          <span aria-hidden className="cor-agent" />
          <span className="cor-tag">
            <b>{agent.agent}</b>
            <span>
              {[agent.task_key, agent.role && agent.role.toLowerCase() !== agent.agent.toLowerCase() ? agent.role : null]
                .filter(Boolean)
                .join(" · ")}
            </span>
          </span>
        </Link>
      )}
      {moreAgents > 0 && <span className="cor-cell-more">+{moreAgents}</span>}
      {you[0] && (
        <Link href={href} className="cor-tag-link">
          <span aria-hidden className="cor-you" />
          <span className="cor-tag amber">
            <b>{TE_TOCA_VERBS[you[0].kind]}</b>
            <span>{you.length > 1 ? `y ${you.length - 1} más` : you[0].title}</span>
          </span>
        </Link>
      )}
    </div>
  );
}

function Lane({ lane, i }: { lane: LaneView; i: number }) {
  const style = {
    "--cor-speed": `${lane.pace === "still" ? 16 : SPEEDS[i % SPEEDS.length]}s`,
    "--cor-delay": `-${(i * 2.3) % 9}s`,
  } as CSSProperties;
  return (
    <li className="cor-lane" data-lane={lane.slug} data-paused={lane.paused || undefined}>
      <Link className="cor-lane-name" href={`/p/${lane.slug}`}>
        <Logo slug={lane.slug} title={lane.title} />
        <span className="cor-lane-text">
          <span className="cor-lane-title">{lane.title}</span>
          <span className="cor-cap cor-ellipsis" title={lane.caption}>
            {lane.caption}
          </span>
        </span>
      </Link>
      <div className={`cor-track ${lane.pace === "off" ? "off" : lane.pace === "still" ? "still" : ""}`} style={style}>
        {lane.pace === "live" && (
          <>
            <span className="cor-spark" aria-hidden style={{ animationDelay: `-${(i * 3.1) % 11}s` }} />
            <span className="cor-spark" aria-hidden style={{ animationDuration: "16s", animationDelay: `-${(i * 5.3) % 16}s` }} />
          </>
        )}
        {RAIL_COLUMNS.map((c) => (
          <Cell key={c} lane={lane} col={c} />
        ))}
        {lane.paused && (
          <div className="cor-lane-over">
            <span className="cor-body">En pausa: nada arranca aquí.</span>
            <span className="cor-cap">Se reanuda en Plania</span>
          </div>
        )}
      </div>
      <span className={`cor-mini ${lane.pace === "off" ? "off" : ""}`} aria-hidden>
        {RAIL_COLUMNS.map((c) => {
          const cell = lane.cells[c];
          return <span key={c} className={`t ${cell.you.length ? "yo" : cell.agent ? "ag" : cell.count ? "on" : ""}`} />;
        })}
      </span>
    </li>
  );
}

export function Stream({ projects }: { projects: ProjectRow[] }) {
  return (
    <section className="cor-stream" aria-label="Proyectos">
      <div className="cor-cols" aria-hidden>
        <span />
        <div>
          {RAIL_COLUMNS.map((c) => (
            <span key={c} className={c === "build" ? "on" : undefined}>
              {RAIL_LABELS[c]}
            </span>
          ))}
        </div>
      </div>
      {projects.length === 0 ? (
        <p className="cor-empty cor-text">Plania no tiene proyectos.</p>
      ) : (
        <ul className="cor-lanes">
          {projects.map((p, i) => (
            <Lane key={p.slug} lane={laneOf(p)} i={i} />
          ))}
        </ul>
      )}
    </section>
  );
}
