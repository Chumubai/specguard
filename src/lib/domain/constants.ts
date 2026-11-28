/**
 * 全局枚举与常量。
 * 只放"值"，不放逻辑：schema、zod、UI 都从这里取，避免三处各写一份字符串。
 */

export const REVIEW_STATUSES = [
  "draft",
  "queued",
  "running",
  "succeeded",
  "failed",
] as const;
export type ReviewStatus = (typeof REVIEW_STATUSES)[number];

export const JOB_STATUSES = ["queued", "running", "succeeded", "failed"] as const;
export type JobStatus = (typeof JOB_STATUSES)[number];

export const CATEGORIES = [
  "vague",
  "conflict",
  "missing_acceptance",
  "untestable",
  "missing_edge",
] as const;
export type Category = (typeof CATEGORIES)[number];

export const CATEGORY_LABELS: Record<Category, string> = {
  vague: "描述模糊",
  conflict: "前后冲突",
  missing_acceptance: "缺少验收标准",
  untestable: "难以测试",
  missing_edge: "边界场景缺失",
};

export const SEVERITIES = ["high", "medium", "low"] as const;
export type Severity = (typeof SEVERITIES)[number];

export const SEVERITY_LABELS: Record<Severity, string> = {
  high: "高",
  medium: "中",
  low: "低",
};

export const DECISIONS = ["pending", "accepted", "ignored"] as const;
export type Decision = (typeof DECISIONS)[number];

/** worker 写入的失败类别，界面按它给建议动作 */
export const JOB_ERROR_CODES = [
  "llm_timeout",
  "llm_rate_limited",
  "llm_upstream",
  "llm_auth",
  "llm_billing",
  "llm_config",
  "llm_invalid_json",
  "internal",
] as const;
export type JobErrorCode = (typeof JOB_ERROR_CODES)[number];

export const JOB_ERROR_LABELS: Record<JobErrorCode, string> = {
  llm_timeout: "模型响应超时",
  llm_rate_limited: "模型限流",
  llm_upstream: "模型服务异常",
  llm_auth: "API Key 无效",
  llm_billing: "账户余额不足",
  llm_config: "模型配置不可用",
  llm_invalid_json: "模型返回格式错误",
  internal: "内部错误",
};

export const EVENT_TYPES = [
  "job_queued",
  "job_claimed",
  "job_retry_scheduled",
  "job_succeeded",
  "job_failed",
  "job_reclaimed",
  "llm_invalid_json",
  "drop_invalid_quote",
  "drop_duplicate",
  "drop_over_limit",
] as const;
export type EventType = (typeof EVENT_TYPES)[number];

/** 设置页的审计事件：只记「谁在什么时候改了什么」，不记 key 本体 */
export const SETTINGS_EVENT_TYPES = [
  "llm_settings_saved",
  "llm_settings_cleared",
  "llm_test_ok",
  "llm_test_failed",
] as const;
export type SettingsEventType = (typeof SETTINGS_EVENT_TYPES)[number];

/** 输入长度上限：与原方案的「超限拒绝，不静默截断」一致 */
export const MAX_SOURCE_CHARS = 30_000;
export const MAX_TITLE_CHARS = 80;
export const MAX_NOTE_CHARS = 500;
export const MAX_ISSUES_PER_BLOCK = 3;
export const MAX_ISSUES_PER_REVIEW = 20;

/**
 * 每用户提交限流（设计 §11）：单实例内存实现，演示够用。
 * 只统计「新建审阅任务」，重复提交复用现有 job 时不消耗配额。
 */
export const RATE_LIMIT_MAX_RUNS = 3;
export const RATE_LIMIT_WINDOW_MS = 10 * 60 * 1000;
