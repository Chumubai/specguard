import type Database from "better-sqlite3";
import { betterAuth } from "better-auth";
import { getDb } from "./db/client";
import { readEnv } from "./env";

/**
 * better-auth 实例。
 * 用内置 Kysely 适配器（直接吃 better-sqlite3 的 Database），而不是 Drizzle 适配器：
 * 这样认证表由 better-auth 自己的迁移创建，我们不用手抄它的 4 张表结构（抄错会在运行时才炸）。
 * 代价是同一进程里有两条连接访问同一个文件 —— WAL 模式下没问题。
 */

export function createAuth(opts: {
  sqlite: Database.Database;
  secret: string;
  baseURL: string;
}) {
  return betterAuth({
    database: opts.sqlite,
    secret: opts.secret,
    baseURL: opts.baseURL,
    emailAndPassword: {
      enabled: true,
      autoSignIn: true,
      minPasswordLength: 8,
    },
    session: {
      expiresIn: 60 * 60 * 24 * 7,
      updateAge: 60 * 60 * 24,
    },
    advanced: {
      // 本地演示：cookie 不设 Secure，否则 http://localhost 下登录态写不进去
      useSecureCookies: false,
    },
  });
}

export type Auth = ReturnType<typeof createAuth>;

let cached: Auth | null = null;

export function getAuth(): Auth {
  if (!cached) {
    const env = readEnv();
    const { sqlite } = getDb();
    cached = createAuth({
      sqlite,
      secret: env.authSecret,
      baseURL: env.authUrl,
    });
  }
  return cached;
}
