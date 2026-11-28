import type {
  Category,
  Decision,
  JobStatus,
  ReviewStatus,
  Severity,
} from "./domain/constants";
import type { Block } from "./domain/blocks";
import type { Issue, Review, ReviewJob } from "./db/schema";

/** 服务端 → 客户端的数据形状。只带页面需要展示的字段，不把整行数据库记录丢过去。 */

export interface ReviewDTO {
  id: string;
  title: string;
  status: ReviewStatus;
  sourceText: string;
  charCount: number;
  createdAt: number;
  updatedAt: number;
}

export interface JobDTO {
  id: string;
  status: JobStatus;
  runNo: number;
  attempts: number;
  model: string;
  promptVersion: string;
  errorCode: string | null;
  errorMessage: string | null;
  startedAt: number | null;
  finishedAt: number | null;
  progressDone: number;
  progressTotal: number;
}

export interface IssueDTO {
  id: string;
  blockId: string;
  quote: string;
  quoteStart: number;
  quoteEnd: number;
  category: Category;
  severity: Severity;
  reason: string;
  suggestion: string;
  confidence: number | null;
  decision: Decision;
  note: string | null;
}

export interface ReviewDetailDTO {
  review: ReviewDTO;
  job: JobDTO | null;
  issues: IssueDTO[];
  blocks: Block[];
  queuePosition: number | null;
}

/** 设置页用的形状：永远不含明文 key */
export interface LlmSettingsDTO {
  configured: boolean;
  preset: string | null;
  model: string | null;
  keyHint: string | null;
  updatedAt: number | null;
  source: "user" | "env" | "fake";
  descriptor: string;
  decryptError: boolean;
  warning: string | null;
}

export function toReviewDTO(review: Review): ReviewDTO {
  return {
    id: review.id,
    title: review.title,
    status: review.status,
    sourceText: review.sourceText,
    charCount: review.charCount,
    createdAt: review.createdAt,
    updatedAt: review.updatedAt,
  };
}

export function toJobDTO(job: ReviewJob | null): JobDTO | null {
  if (!job) return null;
  return {
    id: job.id,
    status: job.status,
    runNo: job.runNo,
    attempts: job.attempts,
    model: job.model,
    promptVersion: job.promptVersion,
    errorCode: job.errorCode,
    errorMessage: job.errorMessage,
    startedAt: job.startedAt,
    finishedAt: job.finishedAt,
    progressDone: job.progressDone,
    progressTotal: job.progressTotal,
  };
}

export function toIssueDTO(issue: Issue): IssueDTO {
  return {
    id: issue.id,
    blockId: issue.blockId,
    quote: issue.quote,
    quoteStart: issue.quoteStart,
    quoteEnd: issue.quoteEnd,
    category: issue.category,
    severity: issue.severity,
    reason: issue.reason,
    suggestion: issue.suggestion,
    confidence: issue.confidence,
    decision: issue.decision,
    note: issue.note,
  };
}
