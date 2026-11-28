import { sql } from "drizzle-orm";
import {
  check,
  index,
  integer,
  real,
  sqliteTable,
  text,
  uniqueIndex,
} from "drizzle-orm/sqlite-core";
import {
  CATEGORIES,
  DECISIONS,
  JOB_STATUSES,
  REVIEW_STATUSES,
  SEVERITIES,
} from "../domain/constants";

/**
 * 业务表。
 * 注意：认证表（user / session / account / verification）由 better-auth 自己的迁移创建，
 * 不在本 schema 里，因此 reviews.user_id 没有外键约束 —— 这是有意的，见 docs/decisions D14。
 */

export const reviews = sqliteTable(
  "reviews",
  {
    id: text("id").primaryKey(),
    userId: text("user_id").notNull(),
    title: text("title").notNull(),
    sourceText: text("source_text").notNull(),
    sourceHash: text("source_hash").notNull(),
    charCount: integer("char_count").notNull(),
    status: text("status", { enum: REVIEW_STATUSES }).notNull().default("draft"),
    createdAt: integer("created_at").notNull(),
    updatedAt: integer("updated_at").notNull(),
  },
  (t) => [
    index("reviews_user_time").on(t.userId, t.createdAt),
    check("reviews_status_check", sql`${t.status} in ${sql.raw(`(${REVIEW_STATUSES.map((s) => `'${s}'`).join(",")})`)}`),
  ],
);

export const reviewJobs = sqliteTable(
  "review_jobs",
  {
    id: text("id").primaryKey(),
    reviewId: text("review_id")
      .notNull()
      .references(() => reviews.id, { onDelete: "cascade" }),
    status: text("status", { enum: JOB_STATUSES }).notNull(),
    runNo: integer("run_no").notNull(),
    attempts: integer("attempts").notNull().default(0),
    progressDone: integer("progress_done").notNull().default(0),
    progressTotal: integer("progress_total").notNull().default(0),
    model: text("model").notNull(),
    promptVersion: text("prompt_version").notNull(),
    errorCode: text("error_code"),
    errorMessage: text("error_message"),
    lockedAt: integer("locked_at"),
    runAfter: integer("run_after").notNull().default(0),
    startedAt: integer("started_at"),
    finishedAt: integer("finished_at"),
    inputTokens: integer("input_tokens"),
    outputTokens: integer("output_tokens"),
    createdAt: integer("created_at").notNull(),
  },
  (t) => [
    // 同一个 review 同时只能有一个活动任务：幂等由数据库保证，不靠前端禁按钮
    uniqueIndex("jobs_one_active")
      .on(t.reviewId)
      .where(sql`${t.status} in ('queued','running')`),
    index("jobs_queue").on(t.status, t.runAfter),
    check("jobs_status_check", sql`${t.status} in ${sql.raw(`(${JOB_STATUSES.map((s) => `'${s}'`).join(",")})`)}`),
  ],
);

export const issues = sqliteTable(
  "issues",
  {
    id: text("id").primaryKey(),
    reviewId: text("review_id")
      .notNull()
      .references(() => reviews.id, { onDelete: "cascade" }),
    jobId: text("job_id")
      .notNull()
      .references(() => reviewJobs.id, { onDelete: "cascade" }),
    blockId: text("block_id").notNull(),
    quote: text("quote").notNull(),
    quoteNorm: text("quote_norm").notNull(),
    quoteStart: integer("quote_start").notNull(),
    quoteEnd: integer("quote_end").notNull(),
    category: text("category", { enum: CATEGORIES }).notNull(),
    severity: text("severity", { enum: SEVERITIES }).notNull(),
    reason: text("reason").notNull(),
    suggestion: text("suggestion").notNull(),
    confidence: real("confidence"),
    decision: text("decision", { enum: DECISIONS }).notNull().default("pending"),
    note: text("note"),
    createdAt: integer("created_at").notNull(),
    decidedAt: integer("decided_at"),
  },
  (t) => [
    uniqueIndex("issues_dedup").on(t.reviewId, t.blockId, t.category, t.quoteNorm),
    index("issues_review").on(t.reviewId, t.blockId),
    check("issues_category_check", sql`${t.category} in ${sql.raw(`(${CATEGORIES.map((c) => `'${c}'`).join(",")})`)}`),
    check("issues_severity_check", sql`${t.severity} in ${sql.raw(`(${SEVERITIES.map((s) => `'${s}'`).join(",")})`)}`),
    check("issues_decision_check", sql`${t.decision} in ${sql.raw(`(${DECISIONS.map((d) => `'${d}'`).join(",")})`)}`),
  ],
);

export const issueEvents = sqliteTable(
  "issue_events",
  {
    id: text("id").primaryKey(),
    reviewId: text("review_id").notNull(),
    issueId: text("issue_id"),
    type: text("type").notNull(),
    payload: text("payload"),
    createdAt: integer("created_at").notNull(),
  },
  (t) => [index("events_review").on(t.reviewId, t.createdAt)],
);

export type Review = typeof reviews.$inferSelect;
export type ReviewJob = typeof reviewJobs.$inferSelect;
export type Issue = typeof issues.$inferSelect;
export type IssueEvent = typeof issueEvents.$inferSelect;

/**
 * 每个用户一份 LLM 配置。
 * baseUrl 不存库：它由 preset 决定（固定白名单），存库反而给了篡改面。
 */
export const llmSettings = sqliteTable("llm_settings", {
  userId: text("user_id").primaryKey(),
  preset: text("preset").notNull(),
  model: text("model").notNull(),
  apiKeyCipher: text("api_key_cipher").notNull(),
  /** 只存掩码用的尾巴，界面上不必解密就能显示 */
  keyHint: text("key_hint").notNull(),
  createdAt: integer("created_at").notNull(),
  updatedAt: integer("updated_at").notNull(),
});

/** 设置变更审计：只记元信息，不记 key 明文或密文 */
export const settingsEvents = sqliteTable(
  "settings_events",
  {
    id: text("id").primaryKey(),
    userId: text("user_id").notNull(),
    type: text("type").notNull(),
    payload: text("payload"),
    createdAt: integer("created_at").notNull(),
  },
  (t) => [index("settings_events_user").on(t.userId, t.createdAt)],
);

export type LlmSetting = typeof llmSettings.$inferSelect;
export type SettingsEvent = typeof settingsEvents.$inferSelect;
