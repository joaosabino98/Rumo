import Database from "better-sqlite3";
import { drizzle } from "drizzle-orm/better-sqlite3";
import fs from "node:fs";
import path from "node:path";
import * as schema from "./schema";

const dbPath = process.env.DATABASE_URL || "./data/rumo.db";
const resolvedPath = path.isAbsolute(dbPath)
  ? dbPath
  : path.join(process.cwd(), dbPath);

fs.mkdirSync(path.dirname(resolvedPath), { recursive: true });

const globalForDb = globalThis as unknown as {
  rumoSqlite?: Database.Database;
};

const sqlite = globalForDb.rumoSqlite ?? new Database(resolvedPath);
sqlite.pragma("journal_mode = WAL");
sqlite.pragma("foreign_keys = ON");

if (process.env.NODE_ENV !== "production") {
  globalForDb.rumoSqlite = sqlite;
}

export const db = drizzle(sqlite, { schema });
export { sqlite };
