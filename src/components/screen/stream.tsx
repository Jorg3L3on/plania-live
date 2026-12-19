import Link from "next/link";
import { ViewTransition, type CSSProperties } from "react";
import type { ProjectData } from "@/contract/light-contract";
import { STAGE_SHORT, tickOf } from "@/lib/corriente-view";
import { RAIL_COLUMNS } from "@/lib/stages";
import { openPrsOf, stuckOf, type Stuck } from "@/lib/insight";
import { RAIL_LABELS, TE_TOCA_VERBS, type RailColumn } from "@/lib/rail";
import type { ProjectRow } from "@/server/screen-data";
import { ShortAge } from "./local-time";
import { Logo } from "./logo";

// Plania's La corriente, read-only: one lane per project across the seven stages, as a glass pill with seven columns.
// A grey dot per piece of work waiting in its stage (a count when there are many), the haloed accent dot where an agent
// works, the amber rhombus where something waits on the owner; a peek on hover or focus says what sits there. A paused
// lane is one slim quiet line; Light never resumes it (that is Plania's). Light adds what the snapshot already knows
// about each lane: when it last changed, its open PRs, its last 24 hours, what looks stuck. On a phone each lane is a
// row with seven ticks instead of the track.

type Running = ProjectData["running"][number];
type TeTocaItem = ProjectData["te_toca"]["items"][number];

const MAX_DOTS = 3;
// Each lane's light passes at its own speed so the stream never moves in lockstep.
const SPEEDS = [9, 11, 8, 7.5, 10, 8.5, 12, 9.5];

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
      : te_toca.count > 0
        ? "te espera"
        : rail.next_key
          ? `sigue ${rail.next_key}`
          : p.headline || "sin siguiente paso";
  return { slug: p.slug, title: p.title, paused, pace, caption, cells };
}

const agentLine = (a: Running) =>
  [a.agent, a.task_key, a.role && a.role.toLowerCase() !== a.agent.toLowerCase() ? a.role : null].filter(Boolean).join(" · ");

function Cell({ lane, col }: { lane: LaneView; col: RailColumn }) {
  const { count, agent, moreAgents, you, titles } = lane.cells[col];
  // The work an agent is on, and what waits on the owner, are drawn as themselves, not as dots too.
  const dots = Math.max(0, count - (agent ? 1 : 0) - you.length);
  // Beside an agent or something of yours there is no room for dots: the rest is a small «+2».
  const crowded = !!agent || you.length > 0;
  const href = `/p/${lane.slug}`;
  const peek = `${lane.slug}-${col}-peek`;
  const hasPeek = count > 0 || !!agent || you.length > 0;
  const described = hasPeek ? peek : undefined;
  return (
    <div className="cor-cell" data-col={col}>
      {dots > 0 && !crowded && (
        <Link href={href} className="lt-cell-n" aria-label={`${dots} en ${RAIL_LABELS[col]} de ${lane.title}`} aria-describedby={described}>
          {dots > MAX_DOTS ? (
            <>
              <span aria-hidden className="cor-dot" />
              <span aria-hidden>{dots}</span>
            </>
          ) : (
            Array.from({ length: dots }, (_, i) => <span key={i} aria-hidden className="cor-dot" />)
          )}
        </Link>
      )}
      {agent && (
        <Link href={href} className="lt-cell-mark" aria-label={`${agentLine(agent)}, en ${RAIL_LABELS[col]} de ${lane.title}`} aria-describedby={described}>
          <span aria-hidden className="cor-agent" />
        </Link>
      )}
      {moreAgents > 0 && (
        <span className="lt-cell-more acc" aria-label={`y ${moreAgents} agentes más`}>
          +{moreAgents}
        </span>
      )}
      {crowded && dots > 0 && (
        <span className="lt-cell-more" aria-label={`y ${dots} más en ${RAIL_LABELS[col]}`}>
          +{dots}
        </span>
      )}
      {you[0] && (
        <Link
          href={`${href}#te-toca`}
          className="lt-cell-mark"
          aria-label={`Te toca: ${TE_TOCA_VERBS[you[0].kind]}, ${you[0].title}${you.length > 1 ? ` y ${you.length - 1} más` : ""}, en ${lane.title}`}
          aria-describedby={described}
        >
          <span aria-hidden className="cor-you" />
        </Link>
      )}
      {hasPeek && (
        <div className="lt-peek" id={peek} role="tooltip">
          <span className="cor-label">
            {RAIL_LABELS[col]} · {count}
          </span>
          {agent && (
            <span className="lt-peek-row">
              <span aria-hidden className="cor-agent still" />
              <b>{agentLine(agent)}</b>
            </span>
          )}
          {you.map((y, i) => (
            <span key={i} className="lt-peek-row you">
              <span aria-hidden className="cor-you flat" />
              <b>
                {TE_TOCA_VERBS[y.kind]} · {y.title}
              </b>
            </span>
          ))}
          {titles.slice(0, 3).map((t, i) => (
            <b key={i}>{t}</b>
          ))}
          {count > 3 && titles.length > 0 && <span className="cor-cap">y {count - Math.min(3, titles.length)} más</span>}
        </div>
      )}
    </div>
  );
}

/** A lane's last 24 hours as a line: twelve two-hour buckets, the last point lit. */
function Spark({ values, label }: { values: number[]; label: string }) {
  const max = Math.max(1, ...values);
  const x = (i: number) => (i / (values.length - 1)) * 60 + 2;
  const y = (v: number) => 20 - (v / max) * 16;
  const flat = values.every((v) => v === 0);
  return (
    <svg className={`lt-spark${flat ? " flat" : ""}`} viewBox="0 0 64 24" role="img" aria-label={label}>
      <polyline
        points={values.map((v, i) => `${x(i).toFixed(1)},${y(v).toFixed(1)}`).join(" ")}
        fill="none"
        stroke="currentColor"
        strokeWidth="1.5"
        strokeLinejoin="round"
        strokeLinecap="round"
        vectorEffect="non-scaling-stroke"
      />
      {!flat && <circle cx={x(values.length - 1)} cy={y(values[values.length - 1]!)} r="2.2" fill="currentColor" />}
    </svg>
  );
}

function Lane({ p, i, spark, stuck }: { p: ProjectRow; i: number; spark: number[]; stuck: Stuck[] }) {
  const lane = laneOf(p);
  const prs = openPrsOf(p.data).length;
  const you = p.data.te_toca.count > 0 && !lane.paused;
  const style = {
    "--cor-speed": `${lane.pace === "still" ? 18 : SPEEDS[i % SPEEDS.length]}s`,
    "--cor-delay": `-${(i * 2.3) % 9}s`,
  } as CSSProperties;
  const total = spark.reduce((n, v) => n + v, 0);
  const stored = RAIL_COLUMNS.reduce((n, c) => n + p.data.rail.columns[c].count, 0);
  const storedLine = stored === 1 ? "1 pieza guardada" : `${stored} piezas guardadas`;
  return (
    <li className={`cor-lane${lane.paused ? " slim" : ""}${you ? " you" : ""}`} data-lane={lane.slug} data-paused={lane.paused || undefined}>
      <Link className="cor-lane-name" href={`/p/${lane.slug}`} data-row>
        <ViewTransition name={`logo-${lane.slug}`} share="lt-morph" default="none">
          <Logo slug={lane.slug} title={lane.title} tone={lane.paused ? "quiet" : you ? "amber" : undefined} />
        </ViewTransition>
        <span className="cor-lane-text">
          <span className="cor-lane-title">
            <b>{lane.title}</b>
            <span className="cor-cap" title="Último cambio">
              <ShortAge iso={p.changedAt.toISOString()} />
            </span>
          </span>
          {lane.paused ? (
            <span className="lt-cap cor-ellipsis lt-phone">En pausa · se reanuda en Plania</span>
          ) : (
            <span className="lt-cap cor-ellipsis lt-lane-cap" title={lane.caption}>
              <span className={you && lane.caption === "te espera" ? "cor-amber" : undefined}>{lane.caption}</span>
              {prs > 0 && <span className="lt-good"> · {prs} PR</span>}
              {stuck.length > 0 && (
                <span className="lt-bad" title={stuck.map((s) => s.line).join(" · ")}>
                  {" "}
                  · parado
                </span>
              )}
            </span>
          )}
        </span>
      </Link>
      {lane.paused ? (
        <p className="lt-slim lt-cap">
          En pausa · nada arranca aquí, se reanuda en Plania{stored > 0 ? ` · ${storedLine}` : ""}
        </p>
      ) : (
        <div className={`cor-track${lane.pace === "still" ? " still" : ""}`} style={style}>
          <span className="cor-flow" aria-hidden>
            {lane.pace === "live" && (
              <>
                <span className="cor-spark" style={{ animationDelay: `-${(i * 3.1) % 11}s` }} />
                <span className="cor-spark" style={{ animationDuration: "17s", animationDelay: `-${(i * 5.3) % 17}s` }} />
              </>
            )}
          </span>
          {RAIL_COLUMNS.map((c) => (
            <Cell key={c} lane={lane} col={c} />
          ))}
        </div>
      )}
      {lane.paused ? (
        <span className="lt-spark-gap" />
      ) : (
        <Spark values={spark} label={total === 0 ? `${lane.title}: sin actividad en 24 horas` : `${lane.title}: ${total} eventos en 24 horas`} />
      )}
      {!lane.paused && (
        <span className="lt-ph mini lt-lane-ticks" aria-hidden>
          {RAIL_COLUMNS.map((c) => {
            const t = tickOf(lane.cells[c]);
            return <i key={c} className={t || undefined} />;
          })}
        </span>
      )}
    </li>
  );
}

/** `projects` come already in attention order; `sparks` maps a slug to its twelve buckets; `now` dates what is stuck. */
export function Stream({ projects, sparks, now }: { projects: ProjectRow[]; sparks: Map<string, number[]>; now: number }) {
  return (
    <section className="lt-glass cor-stream lt-dim" aria-labelledby="corriente-h">
      <div className="cor-cols">
        <h2 id="corriente-h" className="cor-label">
          La corriente
        </h2>
        <div className="lt-desk" aria-hidden>
          {RAIL_COLUMNS.map((c) => (
            <span key={c} className={c === "build" ? "on" : undefined} title={STAGE_SHORT[c] !== RAIL_LABELS[c] ? RAIL_LABELS[c] : undefined}>
              {STAGE_SHORT[c]}
            </span>
          ))}
        </div>
        <span className="lt-cols-end lt-desk" aria-hidden>
          24 h
        </span>
        <span className="lt-cols-end lt-phone" aria-hidden>
          idea → revisión
        </span>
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
