/**
 * 引用定位：把模型返回的 quote 映射回原文的精确字符区间。
 *
 * 做法：归一化时同步建立「归一化下标 → 原文下标」的映射表，找到 quote 后用映射表反查。
 * 这样界面能做块内高亮，而不是只能整段标黄。
 */

export interface NormalizedText {
  text: string;
  /** map[i] = 归一化后第 i 个字符在原文中的下标 */
  map: number[];
}

const ZERO_WIDTH = /[\u200b-\u200f\u2028\u2029\ufeff]/;

/**
 * 归一化规则（必须与模型侧「如何抄原文」的约定保持一致）：
 * 1. 逐字符 NFKC（全角字母数字转半角；逐字符做是为了保住下标映射）
 * 2. 删零宽字符
 * 3. 全角空格转半角空格
 * 4. 连续空白折叠成一个空格
 * 5. 去掉首尾空白
 */
export function normalizeWithMap(input: string): NormalizedText {
  const units: string[] = [];
  const map: number[] = [];

  // 注意：map 必须与「UTF-16 单元」一一对应，不能与码点对应。
  // 因为后面用 indexOf 定位，它返回的是 UTF-16 偏移；emoji 占两个单元，
  // 按码点建表会让偏移整体错位一格。
  let index = 0;
  for (const original of input) {
    const originalStart = index;
    index += original.length;

    if (ZERO_WIDTH.test(original)) continue;

    const normalizedChar = original.normalize("NFKC");
    for (const ch of normalizedChar) {
      const piece = ch === "\u3000" ? " " : ch;
      for (let unit = 0; unit < piece.length; unit++) {
        units.push(piece[unit]);
        map.push(originalStart);
      }
    }
  }

  // 折叠空白 + 去首尾
  const collapsed: string[] = [];
  const collapsedMap: number[] = [];
  for (let i = 0; i < units.length; i++) {
    const ch = units[i];
    const isSpace = ch === " " || ch === "\t" || ch === "\n" || ch === "\r";
    if (isSpace) {
      if (collapsed.length === 0) continue;
      if (collapsed[collapsed.length - 1] === " ") continue;
      collapsed.push(" ");
      collapsedMap.push(map[i]);
      continue;
    }
    collapsed.push(ch);
    collapsedMap.push(map[i]);
  }

  while (collapsed.length > 0 && collapsed[collapsed.length - 1] === " ") {
    collapsed.pop();
    collapsedMap.pop();
  }

  return { text: collapsed.join(""), map: collapsedMap };
}

export function normalize(input: string): string {
  return normalizeWithMap(input).text;
}

export interface LocatedQuote {
  /** 块内原始字符起点（含） */
  start: number;
  /** 块内原始字符终点（不含） */
  end: number;
  quoteNorm: string;
}

/**
 * 在单个块内定位 quote。
 * 找不到返回 null —— 调用方必须丢弃这条结果，不能"近似匹配"。
 */
export function locateQuote(blockText: string, quote: string): LocatedQuote | null {
  const normalizedQuote = normalizeWithMap(quote);
  if (!normalizedQuote.text) return null;

  const normalizedBlock = normalizeWithMap(blockText);
  const position = normalizedBlock.text.indexOf(normalizedQuote.text);
  if (position < 0) return null;

  const start = normalizedBlock.map[position];
  const lastIndex = position + normalizedQuote.text.length - 1;
  const lastOriginal = normalizedBlock.map[lastIndex];
  if (start === undefined || lastOriginal === undefined) return null;

  // 终点必须是「最后一个字符的原文起点 + 该字符的 UTF-16 长度」，
  // 否则遇到 emoji / 生僻字（代理对）会把区间截断成半个字符。
  const codePoint = blockText.codePointAt(lastOriginal);
  const lastCharLength = codePoint !== undefined && codePoint > 0xffff ? 2 : 1;

  return {
    start,
    end: lastOriginal + lastCharLength,
    quoteNorm: normalizedQuote.text,
  };
}
