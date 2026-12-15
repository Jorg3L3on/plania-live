/**
 * In-process Postgres for tests: PGlite (Postgres compiled to WASM) with the real migrations
 * from `drizzle/` applied, so the SQL in `apply-snapshot.ts`, `ideas-db.ts`, `rate-limit.ts`
 * and `usage.ts` runs for real. Test-only: never imported by the app.
 */
import { fileURLToPath } from "node:url";
import { PGlite } from "@electric-sql/pglite";
import { drizzle } from "drizzle-orm/pglite";
import { migrate } from "drizzle-orm/pglite/migrator";
import type { Db } from ".";
import * as schema from "./schema";

const MIGRATIONS = fileURLToPath(new URL("../../drizzle", import.meta.url));

export async function createTestDb(): Promise<{ db: Db; close: () => Promise<void> }> {
  const client = new PGlite();
  const db = drizzle({ client, schema });
  await migrate(db, { migrationsFolder: MIGRATIONS });
  return { db: db as unknown as Db, close: () => client.close() };
}
