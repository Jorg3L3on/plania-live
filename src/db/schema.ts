import {
  bigint,
  boolean,
  doublePrecision,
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
  uniqueIndex,
} from "drizzle-orm/pg-core";
import { sql } from "drizzle-orm";
import type { ProjectData } from "@/contract/light-contract";
import type { AnswerInput } from "@/lib/answers";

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

export const answerAction = pgEnum("answer_action", ["approve", "changes", "choose", "reply", "comment"]);
export const answerStatus = pgEnum("answer_status", ["pending", "delivered", "applied", "refused"]);

/**
 * What the owner answered from Light, and the comments they left on a task. Light only keeps them until Plania picks
 * them up and says what it did (`answer_updates`); finished ones go after 90 days.
 */
export const answers = pgTable(
  "answers",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    projectSlug: varchar("project_slug", { length: 63 }).notNull(),
    action: answerAction("action").notNull(),
    /** The card and what it said when it was answered; null for a comment. */
    card: uuid("card"),
    rev: uuid("rev"),
    /** The task the card or the comment is about. */
    key: varchar("key", { length: 20 }),
    /** What it was called on the screen, to name it in lists and notices. */
    title: varchar("title", { length: 200 }).notNull(),
    option: integer("option"),
    /** The owner's words; for an option, what it said (Plania gets its number). */
    text: varchar("text", { length: 2000 }),
    status: answerStatus("status").notNull().default("pending"),
    /** When a sync first handed it to Plania. From then on it cannot be taken back: Plania may be applying it. */
    handedAt: timestamp("handed_at", { withTimezone: true }),
    /** Why Plania did not apply it (contract ANSWER_REFUSALS). */
    reason: varchar("reason", { length: 20 }),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    index("answers_status_idx").on(t.status),
    // One answer per version of a card; a refused one can be given again.
    uniqueIndex("answers_card_rev_idx").on(t.card, t.rev).where(sql`${t.status} <> 'refused'`),
  ],
);

/** An answer waiting for the owner's passkey: single use, five minutes. The answer is kept here, so what the passkey
 *  confirms is exactly what was asked, whatever the browser sends back. */
export const answerChallenge = pgTable("answer_challenge", {
  id: uuid("id").primaryKey().defaultRandom(),
  challenge: text("challenge").notNull(),
  userId: text("user_id")
    .notNull()
    .references(() => user.id, { onDelete: "cascade" }),
  answer: jsonb("answer").$type<AnswerInput>().notNull(),
  expiresAt: timestamp("expires_at", { withTimezone: true }).notNull(),
});

/** The photos of the cards that wait now, as Plania sent them (base64 JPEG). Each goes when its card does. */
export const cardPhoto = pgTable("card_photo", {
  id: uuid("id").primaryKey(),
  jpeg: text("jpeg").notNull(),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
});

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
  /** Accepted snapshots since the table was created (for the usage page). */
  syncCount: integer("sync_count").notNull().default(0),
  /** Things waiting on the owner in the last stored snapshot: a push goes out only when this rises. */
  waiting: integer("waiting").notNull().default(0),
  /**
   * By when the next snapshot should land, on Light's clock: the stored time plus the gap Plania promised
   * (`next_beat_by` minus `sent_at`, contract v2). Null before the first v2 snapshot.
   */
  nextBeatBy: timestamp("next_beat_by", { withTimezone: true }),
});

// ---------------------------------------------------------------------------
// Light's own housekeeping tables (Salud). None of them holds anything from Plania beyond counts.
// ---------------------------------------------------------------------------

/**
 * What happened at Light's doors: a ring of the latest 500 rows. `detail` carries field paths, reasons and
 * sources only, never a value from a request (see CLAUDE.md: errors list paths, never values).
 */
export const auditLog = pgTable(
  "audit_log",
  {
    id: serial("id").primaryKey(),
    at: timestamp("at", { withTimezone: true }).notNull().defaultNow(),
    kind: varchar("kind", { length: 40 }).notNull(),
    detail: varchar("detail", { length: 200 }),
  },
  (t) => [index("audit_log_at_idx").on(t.at)],
);

/** The heartbeat strip: one row per 5-minute bucket that saw a sync request. Rows older than 48 h are pruned. */
export const syncBeat = pgTable("sync_beat", {
  bucket: timestamp("bucket", { withTimezone: true }).primaryKey(),
  /** Snapshots stored in the bucket. */
  syncs: integer("syncs").notNull().default(0),
  /** Requests refused in the bucket (bad signature, replay, contract…). */
  rejected: integer("rejected").notNull().default(0),
});

/** First-party web vitals, a ring of the latest 500 samples. `route` is a pattern (`/p/[slug]`), never a URL. */
export const webVitals = pgTable(
  "web_vitals",
  {
    id: serial("id").primaryKey(),
    at: timestamp("at", { withTimezone: true }).notNull().defaultNow(),
    metric: varchar("metric", { length: 8 }).notNull(),
    value: doublePrecision("value").notNull(),
    route: varchar("route", { length: 40 }).notNull(),
  },
  (t) => [index("web_vitals_at_idx").on(t.at)],
);

/** The owner's devices that asked for a push when something starts waiting on them. */
export const pushSubscription = pgTable("push_subscription", {
  id: serial("id").primaryKey(),
  endpoint: text("endpoint").notNull().unique(),
  p256dh: text("p256dh").notNull(),
  auth: text("auth").notNull(),
  /** true: «Algo te espera» only; false: the project and the verb too. */
  discreet: boolean("discreet").notNull().default(true),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  lastSentAt: timestamp("last_sent_at", { withTimezone: true }),
});

/**
 * Fixed-window request counters, one row per key. Shared by Better Auth's own limiter
 * (`rateLimit.storage = "database"`, keys like `127.0.0.1/sign-in/social`) and by
 * `src/server/rate-limit.ts` (keys like `sync:<ip>` and `mcp:<ip>`).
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
// passing `authSchema` (end of file) to the Drizzle adapter.
// ---------------------------------------------------------------------------

export const user = pgTable("user", {
  id: text("id").primaryKey(),
  name: text("name").notNull(),
  email: text("email").notNull().unique(),
  emailVerified: boolean("email_verified").notNull().default(false),
  image: text("image"),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  /** Better Auth twoFactor(): true once a TOTP secret was verified (second step after the password). */
  twoFactorEnabled: boolean("two_factor_enabled").default(false),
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
    /** "credential" accounts (email and password) use the user id here; `password` holds the scrypt hash. */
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

// ---------------------------------------------------------------------------
// OAuth for /api/mcp: tables of Better Auth's jwt() and mcp() plugins
// (@better-auth/oauth-provider 1.7.30; cimd() stores its clients in `oauth_client`
// with `client_discovery_id = "cimd"`). Field names follow `getAuthTables()`; the
// Drizzle adapter maps them through `authSchema` below.
// ---------------------------------------------------------------------------

/** Signing keys for access tokens (private key encrypted with BETTER_AUTH_SECRET). */
export const jwks = pgTable("jwks", {
  id: text("id").primaryKey(),
  publicKey: text("public_key").notNull(),
  privateKey: text("private_key").notNull(),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull(),
  expiresAt: timestamp("expires_at", { withTimezone: true }),
  alg: text("alg"),
  crv: text("crv"),
});

/** OAuth clients: Claude via its Client ID Metadata Document, or via dynamic registration (fallback). */
export const oauthClient = pgTable(
  "oauth_client",
  {
    id: text("id").primaryKey(),
    clientId: text("client_id").notNull().unique(),
    clientSecret: text("client_secret"),
    clientDiscoveryId: text("client_discovery_id"),
    disabled: boolean("disabled").default(false),
    skipConsent: boolean("skip_consent"),
    enableEndSession: boolean("enable_end_session"),
    subjectType: text("subject_type"),
    scopes: text("scopes").array(),
    clientCredentialsScopes: text("client_credentials_scopes").array(),
    userId: text("user_id").references(() => user.id, { onDelete: "cascade" }),
    createdAt: timestamp("created_at", { withTimezone: true }),
    updatedAt: timestamp("updated_at", { withTimezone: true }),
    name: text("name"),
    uri: text("uri"),
    icon: text("icon"),
    contacts: text("contacts").array(),
    tos: text("tos"),
    policy: text("policy"),
    softwareId: text("software_id"),
    softwareVersion: text("software_version"),
    softwareStatement: text("software_statement"),
    redirectUris: text("redirect_uris").array().notNull(),
    postLogoutRedirectUris: text("post_logout_redirect_uris").array(),
    backchannelLogoutUri: text("backchannel_logout_uri"),
    backchannelLogoutSessionRequired: boolean("backchannel_logout_session_required"),
    tokenEndpointAuthMethod: text("token_endpoint_auth_method"),
    applicationType: text("application_type"),
    jwks: text("jwks"),
    jwksUri: text("jwks_uri"),
    grantTypes: text("grant_types").array(),
    responseTypes: text("response_types").array(),
    requirePKCE: boolean("require_pkce"),
    dpopBoundAccessTokens: boolean("dpop_bound_access_tokens"),
    referenceId: text("reference_id"),
    metadata: jsonb("metadata"),
  },
  (t) => [index("oauth_client_user_id_idx").on(t.userId)],
);

/** Protected resources tokens can be issued for: only `<BETTER_AUTH_URL>/api/mcp` (seeded by mcp()). */
export const oauthResource = pgTable("oauth_resource", {
  id: text("id").primaryKey(),
  identifier: text("identifier").notNull().unique(),
  name: text("name").notNull(),
  accessTokenTtl: integer("access_token_ttl"),
  refreshTokenTtl: integer("refresh_token_ttl"),
  signingAlgorithm: text("signing_algorithm"),
  signingKeyId: text("signing_key_id"),
  allowedScopes: text("allowed_scopes").array(),
  customClaims: jsonb("custom_claims"),
  dpopBoundAccessTokensRequired: boolean("dpop_bound_access_tokens_required"),
  disabled: boolean("disabled"),
  createdAt: timestamp("created_at", { withTimezone: true }),
  updatedAt: timestamp("updated_at", { withTimezone: true }),
  policyVersion: integer("policy_version").default(1),
  metadata: jsonb("metadata"),
});

export const oauthClientResource = pgTable(
  "oauth_client_resource",
  {
    id: text("id").primaryKey(),
    clientId: text("client_id")
      .notNull()
      .references(() => oauthClient.clientId, { onDelete: "cascade" }),
    resourceId: text("resource_id")
      .notNull()
      .references(() => oauthResource.identifier, { onDelete: "cascade" }),
    metadata: jsonb("metadata"),
    createdAt: timestamp("created_at", { withTimezone: true }),
  },
  (t) => [
    index("oauth_client_resource_client_id_idx").on(t.clientId),
    index("oauth_client_resource_resource_id_idx").on(t.resourceId),
  ],
);

export const oauthRefreshToken = pgTable(
  "oauth_refresh_token",
  {
    id: text("id").primaryKey(),
    token: text("token").notNull().unique(),
    clientId: text("client_id")
      .notNull()
      .references(() => oauthClient.clientId, { onDelete: "cascade" }),
    sessionId: text("session_id").references(() => session.id, { onDelete: "set null" }),
    userId: text("user_id")
      .notNull()
      .references(() => user.id, { onDelete: "cascade" }),
    referenceId: text("reference_id"),
    authorizationCodeId: text("authorization_code_id"),
    resources: text("resources").array(),
    requestedUserInfoClaims: text("requested_user_info_claims").array(),
    expiresAt: timestamp("expires_at", { withTimezone: true }),
    createdAt: timestamp("created_at", { withTimezone: true }),
    revoked: timestamp("revoked", { withTimezone: true }),
    rotatedAt: timestamp("rotated_at", { withTimezone: true }),
    rotationReplayResponse: text("rotation_replay_response"),
    rotationReplayExpiresAt: timestamp("rotation_replay_expires_at", { withTimezone: true }),
    authTime: timestamp("auth_time", { withTimezone: true }),
    confirmation: jsonb("confirmation"),
    scopes: text("scopes").array().notNull(),
  },
  (t) => [
    index("oauth_refresh_token_client_id_idx").on(t.clientId),
    index("oauth_refresh_token_session_id_idx").on(t.sessionId),
    index("oauth_refresh_token_user_id_idx").on(t.userId),
    index("oauth_refresh_token_authorization_code_id_idx").on(t.authorizationCodeId),
  ],
);

export const oauthAccessToken = pgTable(
  "oauth_access_token",
  {
    id: text("id").primaryKey(),
    token: text("token").unique(),
    clientId: text("client_id")
      .notNull()
      .references(() => oauthClient.clientId, { onDelete: "cascade" }),
    sessionId: text("session_id").references(() => session.id, { onDelete: "set null" }),
    userId: text("user_id").references(() => user.id, { onDelete: "cascade" }),
    referenceId: text("reference_id"),
    authorizationCodeId: text("authorization_code_id"),
    resources: text("resources").array(),
    requestedUserInfoClaims: text("requested_user_info_claims").array(),
    refreshId: text("refresh_id").references(() => oauthRefreshToken.id, { onDelete: "cascade" }),
    expiresAt: timestamp("expires_at", { withTimezone: true }),
    createdAt: timestamp("created_at", { withTimezone: true }),
    revoked: timestamp("revoked", { withTimezone: true }),
    confirmation: jsonb("confirmation"),
    scopes: text("scopes").array().notNull(),
  },
  (t) => [
    index("oauth_access_token_client_id_idx").on(t.clientId),
    index("oauth_access_token_session_id_idx").on(t.sessionId),
    index("oauth_access_token_user_id_idx").on(t.userId),
    index("oauth_access_token_authorization_code_id_idx").on(t.authorizationCodeId),
    index("oauth_access_token_refresh_id_idx").on(t.refreshId),
  ],
);

/** What the owner approved on /consent, per client (so Claude doesn't ask again each time). */
export const oauthConsent = pgTable(
  "oauth_consent",
  {
    id: text("id").primaryKey(),
    clientId: text("client_id")
      .notNull()
      .references(() => oauthClient.clientId, { onDelete: "cascade" }),
    userId: text("user_id").references(() => user.id, { onDelete: "cascade" }),
    referenceId: text("reference_id"),
    resources: text("resources").array(),
    requestedUserInfoClaims: text("requested_user_info_claims").array(),
    scopes: text("scopes").array().notNull(),
    createdAt: timestamp("created_at", { withTimezone: true }),
    updatedAt: timestamp("updated_at", { withTimezone: true }),
  },
  (t) => [
    index("oauth_consent_client_id_idx").on(t.clientId),
    index("oauth_consent_user_id_idx").on(t.userId),
  ],
);

/** Single-use guard for private_key_jwt client assertions (`jti`s seen until they expire). */
export const oauthClientAssertion = pgTable("oauth_client_assertion", {
  id: text("id").primaryKey(),
  expiresAt: timestamp("expires_at", { withTimezone: true }).notNull(),
});

// ---------------------------------------------------------------------------
// Passkeys and TOTP (@better-auth/passkey 1.7.30 and Better Auth's twoFactor()).
// Field names follow each plugin's schema; the owner adds them from Salud while signed in.
// ---------------------------------------------------------------------------

/** WebAuthn credentials of the owner. Only the public key is stored. */
export const passkey = pgTable(
  "passkey",
  {
    id: text("id").primaryKey(),
    name: text("name"),
    publicKey: text("public_key").notNull(),
    userId: text("user_id")
      .notNull()
      .references(() => user.id, { onDelete: "cascade" }),
    credentialID: text("credential_id").notNull(),
    counter: integer("counter").notNull(),
    deviceType: text("device_type").notNull(),
    backedUp: boolean("backed_up").notNull(),
    transports: text("transports"),
    createdAt: timestamp("created_at", { withTimezone: true }),
    aaguid: text("aaguid"),
  },
  (t) => [index("passkey_user_id_idx").on(t.userId), index("passkey_credential_id_idx").on(t.credentialID)],
);

/** TOTP secret and backup codes, both encrypted with BETTER_AUTH_SECRET. */
export const twoFactor = pgTable(
  "two_factor",
  {
    id: text("id").primaryKey(),
    secret: text("secret").notNull(),
    backupCodes: text("backup_codes").notNull(),
    userId: text("user_id")
      .notNull()
      .references(() => user.id, { onDelete: "cascade" }),
    verified: boolean("verified").default(true),
    failedVerificationCount: integer("failed_verification_count").default(0),
    lockedUntil: timestamp("locked_until", { withTimezone: true }),
  },
  (t) => [index("two_factor_secret_idx").on(t.secret), index("two_factor_user_id_idx").on(t.userId)],
);

/** Every table Better Auth reads or writes, keyed by its model name (passed to the Drizzle adapter). */
export const authSchema = {
  user,
  session,
  account,
  verification,
  rateLimit,
  jwks,
  oauthClient,
  oauthResource,
  oauthClientResource,
  oauthRefreshToken,
  oauthAccessToken,
  oauthConsent,
  oauthClientAssertion,
  passkey,
  twoFactor,
};
