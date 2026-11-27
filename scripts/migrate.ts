/**
 * 一个命令建好所有表：
 * 1) better-auth 的 4 张认证表（它自己的迁移器）
 * 2) 业务表（drizzle 迁移，从 drizzle/ 目录读）
 *
 * 顺序不能反：drizzle 迁移里有外键引用 reviews，而 reviews 又依赖认证用户存在。
 */
import { migrate } from "drizzle-orm/better-sqlite3/migrator";
import { getMigrations } from "better-auth/db/migration";
import { createDb, resolveDbPath } from "../src/lib/db/client";
import { createAuth } from "../src/lib/auth";
import { loadEnvFiles, readEnv } from "../src/lib/env";

async function main() {
  loadEnvFiles();
  const env = readEnv();
  const dbPath = resolveDbPath(env.dbPath);
  console.log(`[migrate] database = ${dbPath}`);

  const { db, sqlite } = createDb(dbPath);

  const auth = createAuth({
    sqlite,
    secret: env.authSecret,
    baseURL: env.authUrl,
  });

  const { runMigrations } = await getMigrations(auth.options);
  await runMigrations();
  console.log("[migrate] better-auth tables ok");

  migrate(db, { migrationsFolder: "./drizzle" });
  console.log("[migrate] business tables ok");

  sqlite.close();
}

main().catch((err) => {
  console.error("[migrate] failed:", err);
  process.exit(1);
});
