import { splitBlocks } from "@/lib/domain/blocks";
import { acceptCandidates } from "@/lib/domain/validation";
import type { ReviewDetailDTO } from "@/lib/dto";
import { createFakeProvider } from "@/lib/llm/fake";
import { parseLlmResponse } from "@/lib/llm/parse";
import { SAMPLE_DOC } from "@/lib/sample";

/**
 * /demo 用：不起数据库、不登录、不花钱。
 * 走的是和真实链路完全相同的「切块 → provider → 校验 → 定位」四步，
 * 只是 provider 换成了假实现。
 */
export async function buildDemoDetail(): Promise<ReviewDetailDTO> {
  const blocks = splitBlocks(SAMPLE_DOC);
  const provider = createFakeProvider();
  const response = await provider.review({ blocks });
  const parsed = parseLlmResponse(response.raw);
  const { accepted } = acceptCandidates(parsed.candidates, blocks);

  const now = Date.now();

  return {
    review: {
      id: "demo",
      title: "示例：活动配置后台需求",
      status: "succeeded",
      sourceText: SAMPLE_DOC,
      charCount: [...SAMPLE_DOC].length,
      createdAt: now,
      updatedAt: now,
    },
    job: {
      id: "demo-job",
      status: "succeeded",
      runNo: 1,
      attempts: 1,
      model: "fake（示例数据）",
      promptVersion: "v1",
      errorCode: null,
      errorMessage: null,
      startedAt: now - 4200,
      finishedAt: now,
      progressDone: 1,
      progressTotal: 1,
    },
    issues: accepted.map((issue, index) => ({
      id: `demo-issue-${index + 1}`,
      blockId: issue.blockId,
      quote: issue.quote,
      quoteStart: issue.quoteStart,
      quoteEnd: issue.quoteEnd,
      category: issue.category,
      severity: issue.severity,
      reason: issue.reason,
      suggestion: issue.suggestion,
      confidence: issue.confidence,
      decision: "accepted",
      note: null,
    })),
    blocks,
    queuePosition: null,
  };
}
