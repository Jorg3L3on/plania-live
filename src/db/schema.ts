import {
  bigint,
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

/**
 * Fixed-window request counters, one row per key. Shared by Better Auth's own limiter
 * (`rateLimit.storage = "database"`, keys like `127.0.0.1/sign-in/social`) and by
 * `src/server/rate-limit.ts` (keys like `sync:<ip>`; phase 3 can add `mcp:<ip>`).
 */
export const rateLimit = pgTable("rate_limit", {
  id: text("id").primaryKey(),
  key: text("key").notNull().unique(),
  count: integer("count").notNull(),
  lastRequest: bigint("last_request", { mode: "number" }).notNull(),
});

// ---------------------------------------------------------------------------
// Better Auth core tables (user, session, account, verification).
// Field names match Better Auth 1.7's core schema; `src/lib/auth.ts` maps them by
// passing this module to the Drizzle adapter. Phase 3's mcp()/cimd() plugins add
// their OAuth tables here (regenerate with the Better Auth CLI, then `pnpm db:generate`).
// ---------------------------------------------------------------------------

export const user = pgTable("user", {
  id: text("id").primaryKey(),
  name: text("name").notNull(),
  email: text("email").notNull().unique(),
  emailVerified: boolean("email_verified").notNull().default(false),
  image: text("image"),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
});

export const session = pgTable(
  "session",
  {
    id: text("id").primaryKey(),
    expiresAt: timestamp("expires_at", { withTimezone: true }).notNull(),
    token: text("token").notNull().unique(),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
    ipAddress: text("ip_address"),
    userAgent: text("user_agent"),
    userId: text("user_id")
      .notNull()
      .references(() => user.id, { onDelete: "cascade" }),
  },
  (t) => [index("session_user_id_idx").on(t.userId)],
);

export const account = pgTable(
  "account",
  {
    id: text("id").primaryKey(),
    /** For GitHub this is the numeric GitHub user id, as a string. */
    accountId: text("account_id").notNull(),
    providerId: text("provider_id").notNull(),
    userId: text("user_id")
      .notNull()
      .references(() => user.id, { onDelete: "cascade" }),
    accessToken: text("access_token"),
    refreshToken: text("refresh_token"),
    idToken: text("id_token"),
    accessTokenExpiresAt: timestamp("access_token_expires_at", { withTimezone: true }),
    refreshTokenExpiresAt: timestamp("refresh_token_expires_at", { withTimezone: true }),
    scope: text("scope"),
    password: text("password"),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [index("account_user_id_idx").on(t.userId)],
);

export const verification = pgTable(
  "verification",
  {
    id: text("id").primaryKey(),
    identifier: text("identifier").notNull(),
    value: text("value").notNull(),
    expiresAt: timestamp("expires_at", { withTimezone: true }).notNull(),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [index("verification_identifier_idx").on(t.identifier)],
);
