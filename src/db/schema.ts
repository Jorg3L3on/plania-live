import {
  boolean,
  integer,
  jsonb,
  pgEnum,
  pgTable,
  serial,
  text,
  timestamp,
  uuid,
  varchar,
  index,
} from "drizzle-orm/pg-core";
import type { ProjectData } from "@/contract/light-contract";

/** Latest snapshot per project. Written only by /api/sync (Plania local); replaced, never accumulated. */
export const projects = pgTable("projects", {
  slug: varchar("slug", { length: 63 }).primaryKey(),
  title: varchar("title", { length: 200 }).notNull(),
  headline: varchar("headline", { length: 200 }).notNull(),
  paused: boolean("paused").notNull().default(false),
  changedAt: timestamp("changed_at", { withTimezone: true }).notNull(),
  data: jsonb("data").$type<ProjectData>().notNull(),
  snapshotAt: timestamp("snapshot_at", { withTimezone: true }).notNull(),
});

/** Short recent-activity feed. Written by sync; only the latest 300 rows are kept. */
export const activity = pgTable(
  "activity",
  {
    id: serial("id").primaryKey(),
    projectSlug: varchar("project_slug", { length: 63 }).notNull(),
    at: timestamp("at", { withTimezone: true }).notNull(),
    kind: varchar("kind", { length: 40 }).notNull(),
    line: varchar("line", { length: 200 }).notNull(),
  },
  (t) => [index("activity_at_idx").on(t.at)],
);

export const ideaSource = pgEnum("idea_source", ["screen", "mcp"]);
export const ideaStatus = pgEnum("idea_status", ["pending", "delivered", "accepted", "discarded"]);

/** The ideas inbox: the only table Light owns. Screen and MCP create; sync updates status. */
export const ideas = pgTable(
  "ideas",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    projectSlug: varchar("project_slug", { length: 63 }).notNull(),
    text: varchar("text", { length: 2000 }).notNull(),
    source: ideaSource("source").notNull(),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    status: ideaStatus("status").notNull().default("pending"),
    planiaKey: varchar("plania_key", { length: 20 }),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [index("ideas_status_idx").on(t.status)],
);

/** Single row (id = 1) describing the last sync. */
export const syncState = pgTable("sync_state", {
  id: integer("id").primaryKey().default(1),
  lastSyncAt: timestamp("last_sync_at", { withTimezone: true }),
  /** Signed timestamp (ms) of the last accepted request; a request must be newer (replay guard). */
  lastRequestTs: text("last_request_ts"),
  lastOk: boolean("last_ok").notNull().default(false),
  planiaVersion: varchar("plania_version", { length: 40 }),
  schemaVersion: integer("schema_version"),
  totals: jsonb("totals").$type<{ in_review: number; open: number; done: number }>(),
  headline: jsonb("headline").$type<{ primary: string; waiting: string }>(),
  counts: jsonb("counts").$type<{ projects: number; activity: number }>(),
});

// Session / OAuth tables come from Better Auth in phase 3 (`npx @better-auth/cli generate`).
