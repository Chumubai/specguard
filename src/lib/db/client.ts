import fs from "node:fs";
import path from "node:path";
import Database from "better-sqlite3";
import { drizzle } from "drizzle-orm/better-sqlite3";
import * as schema from "./schema";

/**
 * 数据库连接的唯一入口。
 * 规则（AGENTS.md §7）：WAL / busy_timeout / foreign_keys 只在这里开，别处不许再建连接。
 * 这样做的原因是同一个 .db 会被两个进程（web + worker）同时打开，缺 WAL 就会互相锁死。
 */

export function resolveDbPath(input?: string): string {
  const raw = input ?? process.env.DATABASE_PATH ?? "./data/app.db";
  if (path.isAbsolute(raw)) return raw;
  // turbopackIgnore：这是运行期读取的配置路径，不需要在构建时追踪整个目录
  return path.join(/* turbopackIgnore: true */ process.cwd(), raw);
}

export function createDb(dbPath: string) {
  fs.mkdirSync(path.dirname(dbPath), { recursive: true });

  const sqlite = new Database(dbPath);
  sqlite.pragma("journal_mode = WAL");
  sqlite.pragma("busy_timeout = 5000");
  sqlite.pragma("foreign_keys = ON");

  const db = drizzle(sqlite, { schema });
  return { db, sqlite, dbPath };
}

export type DbBundle = ReturnType<typeof createDb>;
export type AppDb = DbBundle["db"];

let singleton: DbBundle | null = null;

export function getDb(): DbBundle {
  if (!singleton) {
    singleton = createDb(resolveDbPath());
  }
  return singleton;
}
