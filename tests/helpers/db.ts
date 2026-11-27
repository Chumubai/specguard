import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { migrate } from "drizzle-orm/better-sqlite3/migrator";
import { createDb } from "../../src/lib/db/client";

/**
 * 每个测试文件一个独立的临时数据库文件（不是 :memory:，因为迁移与 WAL 需要真实文件）。
 * 只跑 drizzle 迁移：业务表的外键都指向业务表，认证表在测试里用不到。
 */
export function createTestDb() {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "specguard-test-"));
  const file = path.join(dir, "test.db");
  const bundle = createDb(file);

  migrate(bundle.db, { migrationsFolder: "drizzle" });

  return {
    ...bundle,
    cleanup() {
      bundle.sqlite.close();
      fs.rmSync(dir, { recursive: true, force: true });
    },
  };
}

export function createTestUser(db: ReturnType<typeof createTestDb>["db"], email: string) {
  const id = crypto.randomUUID();
  db.$client
    .prepare(
      `create table if not exists test_users (id text primary key, email text)`,
    )
    .run();
  db.$client.prepare(`insert into test_users (id, email) values (?, ?)`).run(id, email);
  return { id, email };
}
