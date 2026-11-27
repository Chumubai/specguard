/**
 * 段落切块。
 * 纯函数：同样的输入永远得到同样的 block id —— 定位、展示、测试三处都依赖这个性质。
 */

export interface Block {
  /** B001 起，三位补零，保证字符串排序 = 文档顺序 */
  id: string;
  /** 从 1 开始 */
  index: number;
  text: string;
}

/** 少于这个长度的段落与下一段合并，避免出现"一、背景"这种一块只有 3 个字的碎片 */
const MERGE_BELOW = 40;
/** 超过这个长度按句末标点再切，避免单块过长导致引用定位范围太大 */
const MAX_BLOCK = 800;
const SENTENCE_END = /[。！？!?；;\n]/;

export function splitBlocks(sourceText: string): Block[] {
  const normalized = sourceText.replace(/\r\n?/g, "\n").trim();
  if (!normalized) return [];

  const pieces = normalized
    .split(/\n{2,}/)
    .map((s) => s.trim())
    .filter(Boolean);

  const merged: string[] = [];
  for (const piece of pieces) {
    const prev = merged[merged.length - 1];
    if (prev !== undefined && prev.length < MERGE_BELOW) {
      merged[merged.length - 1] = `${prev}\n${piece}`;
    } else {
      merged.push(piece);
    }
  }

  const finalTexts: string[] = [];
  for (const piece of merged) {
    if (piece.length <= MAX_BLOCK) {
      finalTexts.push(piece);
      continue;
    }
    finalTexts.push(...splitLongBlock(piece));
  }

  return finalTexts.map((text, i) => ({
    id: `B${String(i + 1).padStart(3, "0")}`,
    index: i + 1,
    text,
  }));
}

function splitLongBlock(text: string): string[] {
  const out: string[] = [];
  let buffer = "";

  for (const ch of text) {
    buffer += ch;
    if (buffer.length >= MAX_BLOCK && SENTENCE_END.test(ch)) {
      out.push(buffer.trim());
      buffer = "";
    }
  }
  if (buffer.trim()) out.push(buffer.trim());

  return out.filter(Boolean);
}

/** 拼进 prompt 的格式化文本，块之间用空行分隔，块头带编号 */
export function formatBlocksForPrompt(blocks: Block[]): string {
  return blocks.map((b) => `[${b.id}]\n${b.text}`).join("\n\n");
}
