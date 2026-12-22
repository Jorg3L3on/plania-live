// What the screen reads out of a snapshot beyond what Plania wrote into it: who waits on the owner across projects,
// which agents run, how busy the last day was, what looks stuck. Everything here is derived from fields the contract
// already carries (no new data leaves the Mac) and is pure, so the tests call it without a database or a browser.
import type { Card, ProjectData } from "@/contract/light-contract";
import { IDEA_STAGES } from "./stages";
import type { RailColumn } from "./rail";

type TeTocaItem = ProjectData["te_toca"]["items"][number];
type Running = ProjectData["running"][number];
type Initiative = ProjectData["initiatives"][number];

/** The fields of a stored project the screen derives from (a `projects` row has them all). */
export type ProjectLike = {
  slug: string;
  title: string;
  headline: string;
  paused: boolean;
  changedAt: Date;
  data: ProjectData;
};
export type ActivityLike = { projectSlug: string; at: Date; kind: string; line: string };

const HOUR = 3_600_000;
const DAY = 24 * HOUR;

export const isPaused = (p: ProjectLike): boolean => p.paused || p.data.rail.paused;

// ---- order: what needs the owner first

/** 0 waits on the owner, 1 an agent is working, 2 still, 3 paused. */
export function attentionRank(p: ProjectLike): 0 | 1 | 2 | 3 {
  if (isPaused(p)) return 3;
  if (p.data.te_toca.count > 0) return 0;
  if (p.data.running.length > 0) return 1;
  return 2;
}

/** Waits on you, then live, then still, then paused; inside each, the most recently changed first. */
export function sortByAttention<P extends ProjectLike>(projects: P[]): P[] {
  return [...projects].sort((a, b) => attentionRank(a) - attentionRank(b) || b.changedAt.getTime() - a.changedAt.getTime());
}

// ---- «Te toca» across projects

/** `about`: what the work is called, when Plania says (v3); `title` is then the instruction it waits on. */
export type Waiting = {
  slug: string;
  project: string;
  kind: TeTocaItem["kind"];
  title: string;
  column: RailColumn;
  key: string | null;
  since: string | null;
  about: string | null;
  /** v4: what the owner reads and answers here; null when Plania sent no card. */
  card: Card | null;
};

/** Every listed thing that waits on the owner, in attention order. `more` is what Plania counted but did not list. */
export function waitingAcross(projects: ProjectLike[]): { items: Waiting[]; count: number; more: number } {
  const items: Waiting[] = [];
  let count = 0;
  for (const p of sortByAttention(projects)) {
    count += p.data.te_toca.count;
    for (const t of p.data.te_toca.items) {
      // A project stored before contract v3 has none of key, since or about.
      items.push({ slug: p.slug, project: p.title, kind: t.kind, title: t.title, column: t.column, key: t.key ?? null, since: t.since ?? null, about: t.about ?? null, card: t.card ?? null });
    }
  }
  return { items, count, more: Math.max(0, count - items.length) };
}

export type WaitingGroup = { slug: string; project: string; items: Waiting[] };

/** The same items by project, each project where its first item stood: the order `waitingAcross` gave stays. */
export function groupWaiting(items: Waiting[]): WaitingGroup[] {
  const groups: WaitingGroup[] = [];
  for (const w of items) {
    const g = groups.find((x) => x.slug === w.slug);
    if (g) g.items.push(w);
    else groups.push({ slug: w.slug, project: w.project, items: [w] });
  }
  return groups;
}

// ---- agents at work

export type Run = Running & { slug: string; project: string; paused: boolean; about: string | null };

/** The title of the initiative or idea a run works on, when the snapshot lists it (FIL-I3-2 belongs to FIL-I3). */
export function aboutOf(data: ProjectData, taskKey: string): string | null {
  const hit = [...data.initiatives, ...data.ideas].find((x) => x.key === taskKey || taskKey.startsWith(`${x.key}-`));
  return hit?.title ?? null;
}

/** The title of a task the snapshot lists, by its key: an initiative, an idea, or something that waits. Null otherwise. */
export function taskTitle(data: ProjectData, key: string): string | null {
  const own = [...data.initiatives, ...data.ideas].find((x) => x.key === key)?.title;
  if (own) return own;
  const waiting = data.te_toca.items.find((t) => t.key === key);
  return waiting ? (waiting.about ?? waiting.title) : null;
}

/** Every running agent, the longest-running first. Runs of a paused project are listed but marked. */
export function runningAcross(projects: ProjectLike[]): Run[] {
  return projects
    .flatMap((p) => p.data.running.map((r) => ({ ...r, slug: p.slug, project: p.title, paused: isPaused(p), about: aboutOf(p.data, r.task_key) })))
    .sort((a, b) => a.since.localeCompare(b.since));
}

/** «42:07» under an hour, «2 h 05 min» after. A start in the future (clock skew) reads 0:00. */
export function elapsedClock(sinceMs: number, now: number): string {
  const s = Math.max(0, Math.floor((now - sinceMs) / 1000));
  const m = Math.floor(s / 60);
  if (m < 60) return `${m}:${String(s % 60).padStart(2, "0")}`;
  return `${Math.floor(m / 60)} h ${String(m % 60).padStart(2, "0")} min`;
}

/** «12 min», «3 h», «4 d»: the short age used in feeds and lanes. */
export function shortAge(at: Date | number, now: number): string {
  const m = Math.max(0, Math.floor((now - Number(at)) / 60_000));
  if (m < 1) return "ahora";
  if (m < 60) return `${m} min`;
  const h = Math.floor(m / 60);
  if (h < 24) return `${h} h`;
  return `${Math.floor(h / 24)} d`;
}

// ---- what an activity line is about

/** The five shapes a feed line can take. Plania's `kind` is free text, so this reads it by its words. */
export type Tone = "agent" | "toca" | "pr" | "idea" | "done" | "other";

const TONE_WORDS: [Tone, RegExp][] = [
  ["pr", /\bpr\b|pull|merge|fusion/],
  ["toca", /te.?toca|question|pregunta|approval|aprob|plan_ready|delivery|entrega|waiting|espera|answer|respuest/],
  ["idea", /idea/],
  ["done", /done|hecho|closed|cerrad|complete|shipped|publicad|accepted|aceptad/],
  ["agent", /run|agent|agente|start|empez|work|trabaj|build|constru|step|paso|stage|etapa|moved|pas[oó]/],
];

export function toneOf(a: Pick<ActivityLike, "kind" | "line">): Tone {
  const kind = a.kind.toLowerCase();
  for (const [tone, re] of TONE_WORDS) if (re.test(kind)) return tone;
  const line = a.line.toLowerCase();
  for (const [tone, re] of TONE_WORDS) if (re.test(line)) return tone;
  return "other";
}

export const TONE_LABELS: Record<Tone, string> = { agent: "Agentes", toca: "Te toca", pr: "PRs", idea: "Ideas", done: "Hechos", other: "Otros" };

// ---- the last day

export type Pulse = { hours: number[]; total: number; peakHour: number | null; startMs: number };

/** Events per hour over the 24 hours ending now, oldest first. `peakHour` indexes `hours`. */
export function pulseOf(activity: ActivityLike[], now: number): Pulse {
  const startMs = now - DAY;
  const hours = Array<number>(24).fill(0);
  for (const a of activity) {
    const t = a.at.getTime();
    if (t <= startMs || t > now) continue;
    hours[Math.min(23, Math.floor((t - startMs) / HOUR))]! += 1;
  }
  const total = hours.reduce((n, v) => n + v, 0);
  const peak = Math.max(...hours);
  return { hours, total, peakHour: total ? hours.lastIndexOf(peak) : null, startMs };
}

/** A lane's 24 hours in twelve two-hour buckets, oldest first. */
export function sparkOf(activity: ActivityLike[], slug: string, now: number): number[] {
  const start = now - DAY;
  const out = Array<number>(12).fill(0);
  for (const a of activity) {
    const t = a.at.getTime();
    if (a.projectSlug !== slug || t <= start || t > now) continue;
    out[Math.min(11, Math.floor((t - start) / (2 * HOUR)))]! += 1;
  }
  return out;
}

export const openPrsOf = (data: ProjectData): Initiative[] => data.initiatives.filter((i) => i.pr && (i.pr.state === "open" || i.pr.state === "draft"));

// ---- ideas on their way

export type Funnel = { stages: { stage: (typeof IDEA_STAGES)[number]; count: number }[]; total: number; fromLight: number };

export function funnelOf(projects: ProjectLike[]): Funnel {
  const ideas = projects.flatMap((p) => p.data.ideas);
  return {
    stages: IDEA_STAGES.map((stage) => ({ stage, count: ideas.filter((i) => i.stage === stage).length })),
    total: ideas.length,
    fromLight: ideas.filter((i) => i.from_light).length,
  };
}

// ---- since the last visit, and today

export type Briefing = { tone: Tone; count: number }[];

/** How many feed lines of each tone are newer than `sinceMs`, the busiest tone first; empty when nothing is new. */
export function briefingOf(activity: ActivityLike[], sinceMs: number): Briefing {
  const counts = new Map<Tone, number>();
  for (const a of activity) if (a.at.getTime() > sinceMs) counts.set(toneOf(a), (counts.get(toneOf(a)) ?? 0) + 1);
  return [...counts].map(([tone, count]) => ({ tone, count })).sort((a, b) => b.count - a.count);
}

const BRIEF_WORDS: Record<Tone, [string, string]> = {
  toca: ["cosa nueva te espera", "cosas nuevas te esperan"],
  pr: ["movimiento en PRs", "movimientos en PRs"],
  idea: ["idea movida", "ideas movidas"],
  done: ["cosa hecha", "cosas hechas"],
  agent: ["paso de agentes", "pasos de agentes"],
  other: ["cambio más", "cambios más"],
};
export const briefingWord = (b: Briefing[number]): string => `${b.count} ${BRIEF_WORDS[b.tone][b.count === 1 ? 0 : 1]}`;

/** Start of the local day that contains `now`, for a time zone offset in minutes west of UTC (`Date#getTimezoneOffset`). */
export function startOfDay(now: number, tzOffsetMin: number): number {
  const local = now - tzOffsetMin * 60_000;
  return local - (((local % DAY) + DAY) % DAY) + tzOffsetMin * 60_000;
}

/** Feed lines of a tone since the start of the viewer's day: the small «+3 hoy» under a total. */
export function todayCount(activity: ActivityLike[], tone: Tone, now: number, tzOffsetMin: number): number {
  const start = startOfDay(now, tzOffsetMin);
  return activity.filter((a) => a.at.getTime() >= start && toneOf(a) === tone).length;
}

// ---- what looks stuck

/** An agent on one task longer than this is worth a look. */
export const STUCK_RUN_MS = 2 * HOUR;
/** An initiative on hold this long, and an open PR untouched this long. */
export const STUCK_HOLD_DAYS = 3;
export const STUCK_PR_DAYS = 5;

export type Stuck = { kind: "run" | "hold" | "pr"; key: string; title: string; line: string };

/** One quiet red state, no alarm: nothing here means anything is broken, only that it has not moved. */
export function stuckOf(p: ProjectLike, now: number): Stuck[] {
  if (isPaused(p)) return [];
  const out: Stuck[] = [];
  for (const r of p.data.running) {
    const ms = now - new Date(r.since).getTime();
    if (ms > STUCK_RUN_MS) out.push({ kind: "run", key: r.task_key, title: r.agent, line: `${r.agent} lleva ${shortAge(now - ms, now)} en ${r.task_key}` });
  }
  for (const i of p.data.initiatives) {
    const days = Math.floor((now - new Date(i.updated_at).getTime()) / DAY);
    const hold = i.status.toLowerCase() === "on hold";
    if (hold && days >= STUCK_HOLD_DAYS) out.push({ kind: "hold", key: i.key, title: i.title, line: `${i.title} lleva ${days} días en espera` });
    else if (i.pr && (i.pr.state === "open" || i.pr.state === "draft") && days >= STUCK_PR_DAYS)
      out.push({ kind: "pr", key: i.key, title: i.title, line: `PR #${i.pr.number} sin cambios desde hace ${days} días` });
  }
  return out;
}

// ---- the activity feed by day

export type DayGroup<A> = { label: string; rows: A[] };

/** Newest first, grouped as «Hoy», «Ayer», then the weekday and date. `tzOffsetMin` as in `startOfDay`. */
export function groupByDay<A extends { at: Date }>(rows: A[], now: number, tzOffsetMin: number, timeZone?: string): DayGroup<A>[] {
  const today = startOfDay(now, tzOffsetMin);
  const fmt = new Intl.DateTimeFormat("es", { weekday: "short", day: "numeric", month: "short", timeZone });
  const groups: DayGroup<A>[] = [];
  for (const row of [...rows].sort((a, b) => b.at.getTime() - a.at.getTime())) {
    const t = row.at.getTime();
    const label = t >= today ? "Hoy" : t >= today - DAY ? "Ayer" : fmt.format(row.at).replace(/\./g, "");
    const last = groups[groups.length - 1];
    if (last?.label === label) last.rows.push(row);
    else groups.push({ label, rows: [row] });
  }
  return groups;
}
