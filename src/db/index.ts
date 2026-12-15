import { neon } from "@neondatabase/serverless";
import type { BatchItem, BatchResponse } from "drizzle-orm/batch";
import { drizzle as drizzleNeon, type NeonHttpDatabase } from "drizzle-orm/neon-http";
import { drizzle as drizzlePg } from "drizzle-orm/node-postgres";
import type { PgDatabase, PgQueryResultHKT } from "drizzle-orm/pg-core";
import { Pool } from "pg";
import * as schema from "./schema";

let cached: Db | undefined;

/** Neon's hosts speak its HTTP driver (no pool to keep warm on Vercel); any other Postgres gets `pg`. */
export function isNeonUrl(url: string): boolean {
  try {
    const host = new URL(url).hostname;
    return host === "neon.tech" || host.endsWith(".neon.tech") || host.endsWith(".neon.build");
  } catch {
    return false;
  }
}

function createDb(): Db {
  const url = process.env.DATABASE_URL;
  if (!url) throw new Error("DATABASE_URL is not set");
  if (isNeonUrl(url)) return drizzleNeon(neon(url), { schema }) as unknown as Db;
  return drizzlePg(new Pool({ connectionString: url, max: 5 }), { schema }) as unknown as Db;
}

/** Lazily created so builds and tests don't need a database. */
export function getDb(): Db {
  cached ??= createDb();
  return cached;
}

/**
 * Any Postgres database with this schema: Neon HTTP or node-postgres (`getDb`), PGlite in the tests
 * (`src/db/test-db.ts`). Code that only needs plain queries takes this, not the Neon type.
 */
export type Db = PgDatabase<PgQueryResultHKT, typeof schema>;

type Queries = [BatchItem<"pg">, ...BatchItem<"pg">[]];

/**
 * Runs the queries as one unit and returns their results in order. On Neon HTTP that is a
 * single `batch` (one round trip, one transaction); elsewhere (node-postgres, PGlite) the same
 * queries run one by one inside a transaction. `build` receives the handle to build them on.
 */
export async function runBatch<T extends Queries>(db: Db, build: (d: Db) => T): Promise<BatchResponse<T>> {
  if ("batch" in db && typeof db.batch === "function") {
    return (db as unknown as NeonHttpDatabase<typeof schema>).batch(build(db));
  }
  return db.transaction(async (tx) => {
    const out: unknown[] = [];
    for (const q of build(tx)) out.push(await q);
    return out as BatchResponse<T>;
  });
}

export { schema };
