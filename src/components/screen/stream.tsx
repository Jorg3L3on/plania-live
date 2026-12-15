import Link from "next/link";
import { ViewTransition, type CSSProperties } from "react";
import type { ProjectData } from "@/contract/light-contract";
import { RAIL_COLUMNS } from "@/lib/stages";
import { openPrsOf, stuckOf, type Stuck } from "@/lib/insight";
import { RAIL_LABELS, TE_TOCA_VERBS, type RailColumn } from "@/lib/rail";
import type { ProjectRow } from "@/server/screen-data";
import { ShortAge } from "./local-time";
import { Logo } from "./logo";

// Plania's La corriente (plania/ui/src/components/corriente/stream.tsx), read-only: one lane per project across the
// seven stages with the light flowing through it. A violet dot per piece of work waiting in its stage (a count when
// there are many), a white haloed dot where an agent works, an amber rhombus where something waits on the owner. A
// paused lane is dark and slim; Light never resumes it (that is Plania's), so it only says so. Light adds what the
// snapshot already knows about each lane: when it last changed, its open PRs, its last 24 hours, what looks stuck.

type Running = ProjectData["running"][number];
type TeTocaItem = ProjectData["te_toca"]["items"][number];

const MAX_DOTS = 3;
// Each lane breathes at its own speed so the stream never moves in lockstep.
const SPEEDS = [7, 9, 6, 5.5, 8, 6.5, 10, 7.5];


type Pace = "live" | "still" | "off";

export type LaneView = {
  slug: string;
  title: string;
  paused: boolean;
  pace: Pace;
  caption: string;
  cells: Record<RailColumn, { count: number; agent: Running | null; moreAgents: number; you: TeTocaItem[]; titles: string[] }>;
};

const IDEA_COLUMN: Record<ProjectData["ideas"][number]["stage"], RailColumn> = {
  idea: "idea",
  research: "research",
  design: "design",
  planning: "plan",
  ready: "list",
};

/** The titles the snapshot lists for a stage: its ideas, and for the last two the initiatives whose status says so. */
function titlesIn(data: ProjectData, col: RailColumn): string[] {
  const ideas = data.ideas.filter((i) => IDEA_COLUMN[i.stage] === col).map((i) => i.title);
  const word = col === "build" ? /build|progress|constru|doing|curso/ : col === "review" ? /review|revis/ : null;
  const initiatives = word ? data.initiatives.filter((i) => word.test(i.status.toLowerCase())).map((i) => i.title) : [];
  return [...ideas, ...initiatives];
}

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
      return [c, { count: rail.columns[c].count, agent, moreAgents, you: te_toca.items.filter((i) => i.column === c), titles: titlesIn(p.data, c) }];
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
  const { count, agent, moreAgents, you, titles } = lane.cells[col];
  // The work an agent is on, and what waits on the owner, are drawn as themselves, not as dots too.
  const dots = Math.max(0, count - (agent ? 1 : 0) - you.length);
  // Beside an agent or something of yours there is no room for dots: the rest is a small «+2».
  const crowded = !!agent || you.length > 0;
  const href = `/p/${lane.slug}`;
  const peek = `${lane.slug}-${col}-peek`;
  return (
    <div className="cor-cell" data-col={col}>
      {dots > 0 && !crowded && (
        <Link href={href} className="lt-cell-n" aria-label={`${dots} en ${RAIL_LABELS[col]} de ${lane.title}`} aria-describedby={titles.length ? peek : undefined}>
          {dots > MAX_DOTS ? (
            <>
              <span aria-hidden className="cor-dot" />
              {dots}
            </>
          ) : (
            Array.from({ length: dots }, (_, i) => <span key={i} aria-hidden className="cor-dot" />)
          )}
        </Link>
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
      {crowded && dots > 0 && (
        <span className="cor-cell-more" style={{ color: "var(--cor-muted)" }} aria-label={`y ${dots} más en ${RAIL_LABELS[col]}`}>
          +{dots}
        </span>
      )}
      {you[0] && (
        <Link href={`${href}#te-toca`} className="cor-tag-link">
          <span aria-hidden className="cor-you" />
          <span className="cor-tag amber">
            <b>{TE_TOCA_VERBS[you[0].kind]}</b>
            <span>{you.length > 1 ? `y ${you.length - 1} más` : you[0].title}</span>
          </span>
        </Link>
      )}
      {count > 0 && titles.length > 0 && (
        <div className="lt-peek" id={peek} role="tooltip">
          <span className="cor-label">
            {RAIL_LABELS[col]} · {count}
          </span>
          {titles.slice(0, 3).map((t, i) => (
            <b key={i}>{t}</b>
          ))}
          {count > 3 && <span className="cor-cap">y {count - Math.min(3, titles.length)} más</span>}
        </div>
      )}
    </div>
  );
}

/** A lane's last 24 hours as a line: twelve two-hour buckets, the last point lit. */
function Spark({ values, label }: { values: number[]; label: string }) {
  const max = Math.max(1, ...values);
  const x = (i: number) => (i / (values.length - 1)) * 60 + 2;
  const y = (v: number) => 24 - (v / max) * 20;
  const flat = values.every((v) => v === 0);
  return (
    <svg className="lt-spark" viewBox="0 0 64 28" role="img" aria-label={label} preserveAspectRatio="none">
      <polyline
        points={values.map((v, i) => `${x(i).toFixed(1)},${y(v).toFixed(1)}`).join(" ")}
        fill="none"
        stroke={flat ? "rgba(255,255,255,.16)" : "#a78bfa"}
        strokeWidth="1.5"
        strokeLinejoin="round"
        strokeLinecap="round"
        vectorEffect="non-scaling-stroke"
      />
      {!flat && <circle cx={x(values.length - 1)} cy={y(values[values.length - 1]!)} r="2.2" fill="#ddd6fe" />}
    </svg>
  );
}

function Lane({ p, i, spark, stuck }: { p: ProjectRow; i: number; spark: number[]; stuck: Stuck[] }) {
  const lane = laneOf(p);
  const prs = openPrsOf(p.data).length;
  const you = p.data.te_toca.count > 0 && !lane.paused;
  const style = {
    "--cor-speed": `${lane.pace === "still" ? 16 : SPEEDS[i % SPEEDS.length]}s`,
    "--cor-delay": `-${(i * 2.3) % 9}s`,
  } as CSSProperties;
  const total = spark.reduce((n, v) => n + v, 0);
  const stored = RAIL_COLUMNS.reduce((n, c) => n + p.data.rail.columns[c].count, 0);
  return (
    <li className={`cor-lane${lane.paused ? " slim" : ""}${you ? " you" : ""}`} data-lane={lane.slug} data-paused={lane.paused || undefined}>
      <Link className="cor-lane-name" href={`/p/${lane.slug}`} data-row>
        <ViewTransition name={`logo-${lane.slug}`} share="lt-morph" default="none">
          <Logo slug={lane.slug} title={lane.title} />
        </ViewTransition>
        <span className="cor-lane-text">
          <span className="cor-lane-title">{lane.title}</span>
          {!lane.paused && (
            <span className="cor-cap cor-ellipsis" title={lane.caption}>
              {lane.caption}
            </span>
          )}
          <span className="lt-lane-meta">
            <span title="Último cambio">
              hace <ShortAge iso={p.changedAt.toISOString()} />
            </span>
            {prs > 0 && <span className="lt-good">{prs} PR</span>}
            {stuck.length > 0 && (
              <span className="lt-bad" title={stuck.map((s) => s.line).join(" · ")}>
                parado
              </span>
            )}
          </span>
        </span>
      </Link>
      {lane.paused ? (
        <div className="lt-slim">
          <span className="lt-pill">En pausa</span>
          <span className="cor-body">Nada arranca aquí. Se reanuda en Plania.</span>
          {stored > 0 && <span className="cor-cap">{stored === 1 ? "1 pieza guardada" : `${stored} piezas guardadas`}</span>}
        </div>
      ) : (
        <div className={`cor-track ${lane.pace === "still" ? "still" : ""}`} style={style}>
          {lane.pace === "live" && (
            <>
              <span className="cor-spark" aria-hidden style={{ animationDelay: `-${(i * 3.1) % 11}s` }} />
              <span className="cor-spark" aria-hidden style={{ animationDuration: "16s", animationDelay: `-${(i * 5.3) % 16}s` }} />
            </>
          )}
          {RAIL_COLUMNS.map((c) => (
            <Cell key={c} lane={lane} col={c} />
          ))}
        </div>
      )}
      <Spark values={spark} label={total === 0 ? `${lane.title}: sin actividad en 24 horas` : `${lane.title}: ${total} eventos en 24 horas`} />
      <span className={`cor-mini ${lane.pace === "off" ? "off" : ""}`} aria-hidden>
        {RAIL_COLUMNS.map((c) => {
          const cell = lane.cells[c];
          return <span key={c} className={`t ${cell.you.length ? "yo" : cell.agent ? "ag" : cell.count ? "on" : ""}`} />;
        })}
      </span>
    </li>
  );
}

/** `projects` come already in attention order; `sparks` maps a slug to its twelve buckets; `now` dates what is stuck. */
export function Stream({ projects, sparks, now }: { projects: ProjectRow[]; sparks: Map<string, number[]>; now: number }) {
  return (
    <section className="cor-stream lt-dim" aria-label="Proyectos">
      <div className="cor-cols" aria-hidden>
        <span />
        <div>
          {RAIL_COLUMNS.map((c) => (
            <span key={c} className={c === "build" ? "on" : undefined}>
              {RAIL_LABELS[c]}
            </span>
          ))}
        </div>
        <span className="lt-cols-end">24 h</span>
      </div>
      {projects.length === 0 ? (
        <p className="cor-empty cor-text">Plania no tiene proyectos.</p>
      ) : (
        <ul className="cor-lanes">
          {projects.map((p, i) => (
            <Lane key={p.slug} p={p} i={i} spark={sparks.get(p.slug) ?? Array<number>(12).fill(0)} stuck={stuckOf(p, now)} />
          ))}
        </ul>
      )}
    </section>
  );
}
