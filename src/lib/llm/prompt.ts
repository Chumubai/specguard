import fs from "node:fs";
import path from "node:path";
import { formatBlocksForPrompt, type Block } from "../domain/blocks";

export const PROMPT_VERSION = "v1";

/** 提示词随代码版本化：文件在 prompts/v1-review.md，改了就要升版本号 */
const FALLBACK_SYSTEM_PROMPT = `你是需求文档审阅助手。只输出 json 对象 {"issues":[...]}，每条包含 block_id、category、severity、quote、reason、suggestion、confidence。quote 必须是原文中逐字存在的连续片段。`;

let cached: string | null = null;

export function getSystemPrompt(): string {
  if (cached) return cached;

  const file = path.join(process.cwd(), "prompts", `${PROMPT_VERSION}-review.md`);
  try {
    cached = fs.readFileSync(file, "utf8");
  } catch {
    // 生产构建里可能没带 prompts 目录；退化成内联版本，保证服务仍可用
    console.warn(`[prompt] 未找到 ${file}，使用内置提示词`);
    cached = FALLBACK_SYSTEM_PROMPT;
  }
  return cached;
}

export function buildUserMessage(blocks: Block[], repair = false): string {
  const head = "下面是待审阅的需求文档，按段落编号组织：\n\n";
  const tail = repair
    ? "\n\n注意：你上一次的输出不是合法的 json（无法解析）。这次只输出一个 json 对象，不要任何解释文字、不要 markdown 代码块。"
    : "\n\n请按系统提示中的 json 格式输出结果。";

  return `${head}${formatBlocksForPrompt(blocks)}${tail}`;
}
