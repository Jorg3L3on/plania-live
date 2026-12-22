import { describe, expect, it } from "vitest";
import { lightSnapshotSchema, RAIL_COLUMNS, type LightSnapshot } from "./light-contract";

const at = "2026-12-14T10:42:00.000Z";

function snapshot(): LightSnapshot {
  return {
    schema_version: 4,
    plania_version: "0.9.0",
    heartbeat: false,
    sent_at: at,
    next_beat_by: at,
    totals: { in_review: 0, open: 89, done: 1989 },
    headline: { primary: "Nadie trabaja ahora.", waiting: "Siete cosas te esperan." },
    projects: [
      {
        slug: "filmia",
        title: "Filmia",
        headline: "sigue FIL-57",
        paused: false,
        changed_at: at,
        data: {
          initiatives: [
            {
              key: "FIL-57",
              title: "Login",
              status: "review",
              next_action: "Responder",
              pr: { number: 12, state: "open", url: "https://github.com/acme/filmia/pull/12" },
              updated_at: at,
            },
          ],
          ideas: [{ key: "FIL-60", title: "Dark mode", stage: "idea", from_light: true, updated_at: at }],
          running: [],
          te_toca: { count: 1, items: [{ kind: "question", title: "¿Qué color?", column: "review", key: null, since: null, about: null, card: null }] },
          rail: {
            columns: Object.fromEntries(RAIL_COLUMNS.map((c) => [c, { count: 0, in_progress: false }])) as never,
            next_key: "FIL-57",
            paused: false,
          },
        },
      },
    ],
    activity: [{ project_slug: "filmia", at, kind: "pr", line: "PR #12 abierto" }],
    idea_updates: [{ id: "3f1c2b8e-1d2a-4c5b-9e7f-0a1b2c3d4e5f", status: "accepted", plania_key: "FIL-60" }],
    answer_updates: [],
  };
}

describe("lightSnapshotSchema", () => {
  it("accepts a valid snapshot", () => {
    expect(lightSnapshotSchema.safeParse(snapshot()).success).toBe(true);
  });

  it("rejects any field outside the contract (strict at every level)", () => {
    const top = { ...snapshot(), env: { DATABASE_URL: "postgres://x" } };
    expect(lightSnapshotSchema.safeParse(top).success).toBe(false);

    const nested = snapshot();
    (nested.projects[0] as Record<string, unknown>).settings = { token: "ghp_x" };
    expect(lightSnapshotSchema.safeParse(nested).success).toBe(false);

    const deep = snapshot();
    (deep.projects[0].data.initiatives[0] as Record<string, unknown>).log_path = "/Users/me/x.log";
    expect(lightSnapshotSchema.safeParse(deep).success).toBe(false);
  });

  it("accepts Plania's initiative, step and idea keys and the step kind, as Plania's original does", () => {
    const s = snapshot();
    s.projects[0].data.initiatives[0].key = "FIL-I3";
    s.projects[0].data.running = [{ agent: "Dev", role: "dev", task_key: "FIL-I3-2", since: at }];
    s.projects[0].data.ideas[0].key = "FIL-IDEA4";
    s.projects[0].data.te_toca.items.push({ kind: "step", title: "Conecta Vercel", column: "build", key: null, since: null, about: null, card: null });
    expect(lightSnapshotSchema.safeParse(s).success).toBe(true);

    const bad = snapshot();
    bad.projects[0].data.ideas[0].key = "FIL-IDEA";
    expect(lightSnapshotSchema.safeParse(bad).success).toBe(false);
  });

  it("rejects an unknown schema version", () => {
    expect(lightSnapshotSchema.safeParse({ ...snapshot(), schema_version: 2 }).success).toBe(false);
    expect(lightSnapshotSchema.safeParse({ ...snapshot(), schema_version: 5 }).success).toBe(false);
  });

  it("rejects PR links outside github.com and over-long lines", () => {
    const badUrl = snapshot();
    badUrl.projects[0].data.initiatives[0].pr!.url = "https://evil.example/pull/1";
    expect(lightSnapshotSchema.safeParse(badUrl).success).toBe(false);

    const long = snapshot();
    long.activity[0].line = "x".repeat(201);
    expect(lightSnapshotSchema.safeParse(long).success).toBe(false);
  });
});
