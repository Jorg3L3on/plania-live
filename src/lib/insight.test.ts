import { describe, expect, it } from "vitest";
import type { ProjectData } from "@/contract/light-contract";
import {
  aboutOf,
  attentionRank,
  briefingOf,
  briefingWord,
  elapsedClock,
  funnelOf,
  groupByDay,
  pulseOf,
  runningAcross,
  shortAge,
  sortByAttention,
  sparkOf,
  startOfDay,
  stuckOf,
  todayCount,
  toneOf,
  groupWaiting,
  waitingAcross,
  type ProjectLike,
} from "./insight";

const NOW = Date.UTC(2026, 11, 15, 12, 0, 0);
const HOUR = 3_600_000;
const DAY = 24 * HOUR;
const iso = (msAgo: number) => new Date(NOW - msAgo).toISOString();

function data(over: Partial<ProjectData> = {}): ProjectData {
  const col = { count: 0, in_progress: false };
  return {
    rail: { columns: { idea: col, research: col, design: col, plan: col, list: col, build: col, review: col }, next_key: null, paused: false },
    ideas: [],
    running: [],
    te_toca: { count: 0, items: [] },
    initiatives: [],
    ...over,
  };
}
function project(slug: string, over: Partial<ProjectLike> = {}, d: Partial<ProjectData> = {}): ProjectLike {
  return { slug, title: slug.toUpperCase(), headline: "", paused: false, changedAt: new Date(NOW - HOUR), data: data(d), ...over };
}
const line = (kind: string, text: string, msAgo: number, slug = "a") => ({ projectSlug: slug, at: new Date(NOW - msAgo), kind, line: text });

const waits = project("waits", {}, { te_toca: { count: 2, items: [{ kind: "question", title: "¿Qué color?", column: "review", key: null, since: null, about: null, card: null }] } });
const live = project("live", {}, { running: [{ agent: "Dev", role: "dev", task_key: "FIL-57", since: iso(40 * 60_000) }] });
const still = project("still", { changedAt: new Date(NOW - 2 * HOUR) });
const stillNewer = project("newer", { changedAt: new Date(NOW - 60_000) });
const paused = project("paused", { paused: true }, { te_toca: { count: 1, items: [{ kind: "plan", title: "Plan", column: "plan", key: null, since: null, about: null, card: null }] } });

describe("attention order", () => {
  it("ranks waiting, live, still, paused", () => {
    expect([waits, live, still, paused].map(attentionRank)).toEqual([0, 1, 2, 3]);
  });
  it("a paused project is last even when something waits in it", () => {
    expect(sortByAttention([paused, still, live, waits]).map((p) => p.slug)).toEqual(["waits", "live", "still", "paused"]);
  });
  it("breaks ties by the most recent change and does not mutate its input", () => {
    const input = [still, stillNewer];
    expect(sortByAttention(input).map((p) => p.slug)).toEqual(["newer", "still"]);
    expect(input[0]).toBe(still);
  });
  it("a rail marked paused counts as paused", () => {
    expect(attentionRank(project("x", {}, { rail: { ...data().rail, paused: true } }))).toBe(3);
  });
});

describe("waitingAcross", () => {
  it("lists the items in attention order and counts what Plania did not list", () => {
    const w = waitingAcross([paused, waits]);
    expect(w.count).toBe(3);
    expect(w.items.map((i) => i.title)).toEqual(["¿Qué color?", "Plan"]);
    expect(w.items[0]).toMatchObject({ slug: "waits", project: "WAITS", kind: "question", column: "review", key: null, since: null, about: null, card: null });
    expect(w.more).toBe(1);
  });
  it("is empty when nothing waits", () => {
    expect(waitingAcross([live, still])).toEqual({ items: [], count: 0, more: 0 });
  });
});

describe("groupWaiting", () => {
  const w = (slug: string, title: string) => ({
    slug,
    project: slug.toUpperCase(),
    kind: "step" as const,
    title,
    column: "review" as const,
    key: null,
    since: null,
    about: null,
    card: null,
  });
  it("keeps each project where its first item stood and its items in order", () => {
    const groups = groupWaiting([w("zig", "a"), w("pla", "b"), w("zig", "c"), w("pla", "d")]);
    expect(groups.map((g) => g.slug)).toEqual(["zig", "pla"]);
    expect(groups[0]).toMatchObject({ project: "ZIG", items: [{ title: "a" }, { title: "c" }] });
    expect(groups[1].items.map((i) => i.title)).toEqual(["b", "d"]);
  });
  it("is empty for no items", () => {
    expect(groupWaiting([])).toEqual([]);
  });
});

describe("running agents", () => {
  it("names what a run works on, also for a sub-task key", () => {
    const d = data({ initiatives: [{ key: "FIL-I3", title: "Login", status: "active", next_action: null, pr: null, updated_at: iso(0) }] });
    expect(aboutOf(d, "FIL-I3")).toBe("Login");
    expect(aboutOf(d, "FIL-I3-2")).toBe("Login");
    expect(aboutOf(d, "FIL-I30")).toBeNull();
  });
  it("lists the longest-running first and marks paused projects", () => {
    const old = project("old", { paused: true }, { running: [{ agent: "QA", role: "qa", task_key: "X-1", since: iso(3 * HOUR) }] });
    const runs = runningAcross([live, old]);
    expect(runs.map((r) => r.agent)).toEqual(["QA", "Dev"]);
    expect(runs[0]!.paused).toBe(true);
  });
  it("formats the clock", () => {
    expect(elapsedClock(NOW - (42 * 60 + 7) * 1000, NOW)).toBe("42:07");
    expect(elapsedClock(NOW - (2 * 60 + 5) * 60_000, NOW)).toBe("2 h 05 min");
    expect(elapsedClock(NOW + 5000, NOW)).toBe("0:00");
  });
  it("formats short ages", () => {
    expect(shortAge(NOW - 20_000, NOW)).toBe("ahora");
    expect(shortAge(NOW - 12 * 60_000, NOW)).toBe("12 min");
    expect(shortAge(NOW - 3 * HOUR, NOW)).toBe("3 h");
    expect(shortAge(NOW - 4 * DAY, NOW)).toBe("4 d");
    expect(shortAge(NOW + HOUR, NOW)).toBe("ahora");
  });
});

describe("toneOf", () => {
  it("reads Plania's kind first", () => {
    expect(toneOf({ kind: "pr", line: "PR #12 abierto" })).toBe("pr");
    expect(toneOf({ kind: "question", line: "¿Qué color?" })).toBe("toca");
    expect(toneOf({ kind: "run_started", line: "Dev empezó FIL-57" })).toBe("agent");
    expect(toneOf({ kind: "idea_accepted", line: "Tu idea entró como FIL-61" })).toBe("idea");
    expect(toneOf({ kind: "done", line: "Login publicado" })).toBe("done");
  });
  it("falls back to the line, then to other", () => {
    expect(toneOf({ kind: "event", line: "Pregunta nueva: ¿Qué color?" })).toBe("toca");
    expect(toneOf({ kind: "event", line: "Algo" })).toBe("other");
  });
});

describe("the last day", () => {
  const feed = [line("pr", "PR", 30 * 60_000), line("pr", "PR", 40 * 60_000), line("run", "x", 5 * HOUR, "b"), line("run", "old", 25 * HOUR), line("run", "future", -HOUR)];
  it("buckets by hour, oldest first, ignoring what is outside the window", () => {
    const p = pulseOf(feed, NOW);
    expect(p.hours).toHaveLength(24);
    expect(p.total).toBe(3);
    expect(p.hours[23]).toBe(2);
    expect(p.hours[19]).toBe(1);
    expect(p.peakHour).toBe(23);
    expect(p.startMs).toBe(NOW - DAY);
  });
  it("has no peak without events", () => {
    expect(pulseOf([], NOW)).toMatchObject({ total: 0, peakHour: null });
  });
  it("draws one lane's twelve buckets", () => {
    expect(sparkOf(feed, "a", NOW)).toEqual([0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 2]);
    expect(sparkOf(feed, "b", NOW)[9]).toBe(1);
    expect(sparkOf(feed, "none", NOW).every((v) => v === 0)).toBe(true);
  });
});

describe("ideas on their way", () => {
  it("counts by stage and what came from Light", () => {
    const f = funnelOf([
      project("a", {}, { ideas: [{ key: "A-1", title: "x", stage: "idea", from_light: true, updated_at: iso(0) }, { key: "A-2", title: "y", stage: "planning", from_light: false, updated_at: iso(0) }] }),
      project("b", {}, { ideas: [{ key: "B-1", title: "z", stage: "idea", from_light: false, updated_at: iso(0) }] }),
    ]);
    expect(f.stages.map((s) => s.count)).toEqual([2, 0, 0, 1, 0]);
    expect(f).toMatchObject({ total: 3, fromLight: 1 });
  });
});

describe("since the last visit and today", () => {
  const feed = [line("pr", "PR", HOUR), line("question", "q", 2 * HOUR), line("question", "q2", 90 * 60_000), line("pr", "old", 10 * HOUR)];
  it("counts only what is newer, busiest tone first", () => {
    expect(briefingOf(feed, NOW - 3 * HOUR)).toEqual([
      { tone: "toca", count: 2 },
      { tone: "pr", count: 1 },
    ]);
    expect(briefingOf(feed, NOW)).toEqual([]);
  });
  it("words singular and plural", () => {
    expect(briefingWord({ tone: "toca", count: 1 })).toBe("1 cosa nueva te espera");
    expect(briefingWord({ tone: "pr", count: 2 })).toBe("2 movimientos en PRs");
  });
  it("finds the start of the viewer's day", () => {
    // 12:00 UTC is 06:00 in UTC-6 (offset 360): the day began at 06:00 UTC.
    expect(startOfDay(NOW, 360)).toBe(Date.UTC(2026, 11, 15, 6));
    expect(startOfDay(NOW, 0)).toBe(Date.UTC(2026, 11, 15));
    // 12:00 UTC is 01:00 the next day in UTC+13 (offset -780).
    expect(startOfDay(NOW, -780)).toBe(Date.UTC(2026, 11, 15, 11));
  });
  it("counts today's lines of one tone", () => {
    expect(todayCount(feed, "pr", NOW, 0)).toBe(2);
    expect(todayCount(feed, "pr", NOW, 360)).toBe(1);
    expect(todayCount(feed, "done", NOW, 0)).toBe(0);
  });
});

describe("stuckOf", () => {
  const init = (over: Partial<ProjectData["initiatives"][number]>) => ({ key: "K-1", title: "Cosa", status: "active", next_action: null, pr: null, updated_at: iso(0), ...over });
  it("flags an agent past two hours, not before", () => {
    const run = (ms: number) => project("p", {}, { running: [{ agent: "Dev", role: "dev", task_key: "K-1", since: iso(ms) }] });
    expect(stuckOf(run(HOUR), NOW)).toEqual([]);
    expect(stuckOf(run(3 * HOUR), NOW)).toEqual([{ kind: "run", key: "K-1", title: "Dev", line: "Dev lleva 3 h en K-1" }]);
  });
  it("flags an initiative on hold for three days and an open PR untouched for five", () => {
    const p = project("p", {}, {
      initiatives: [
        init({ key: "K-1", status: "On hold", updated_at: iso(3 * DAY + HOUR) }),
        init({ key: "K-2", status: "on hold", updated_at: iso(2 * DAY) }),
        init({ key: "K-3", pr: { number: 7, state: "open", url: "https://example.com/7" }, updated_at: iso(6 * DAY) }),
        init({ key: "K-4", pr: { number: 8, state: "merged", url: "https://example.com/8" }, updated_at: iso(9 * DAY) }),
      ],
    });
    expect(stuckOf(p, NOW).map((s) => [s.kind, s.key])).toEqual([
      ["hold", "K-1"],
      ["pr", "K-3"],
    ]);
  });
  it("says nothing about a paused project", () => {
    expect(stuckOf(project("p", { paused: true }, { running: [{ agent: "Dev", role: "dev", task_key: "K-1", since: iso(9 * HOUR) }] }), NOW)).toEqual([]);
  });
});

describe("groupByDay", () => {
  it("groups newest first under Hoy, Ayer and the date", () => {
    const rows = [{ at: new Date(NOW - 3 * DAY) }, { at: new Date(NOW - HOUR) }, { at: new Date(NOW - 20 * HOUR) }, { at: new Date(NOW - 2 * HOUR) }];
    const groups = groupByDay(rows, NOW, 0, "UTC");
    expect(groups.map((g) => [g.label, g.rows.length])).toEqual([
      ["Hoy", 2],
      ["Ayer", 1],
      ["sáb, 12 dic", 1],
    ]);
    expect(groups[0]!.rows[0]!.at.getTime()).toBe(NOW - HOUR);
  });
});
