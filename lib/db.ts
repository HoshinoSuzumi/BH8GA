import "server-only";

import { createKysely } from "@vercel/postgres-kysely";
import type { DB } from "@/types/database";

let database: ReturnType<typeof createKysely<DB>> | undefined;

export function hasDatabaseConfig(): boolean {
  return Boolean(process.env.POSTGRES_URL || process.env.DATABASE_URL);
}

export function getDb() {
  // Defer connection creation until runtime requests so builds do not require live credentials.
  database ??= createKysely<DB>();
  return database;
}
