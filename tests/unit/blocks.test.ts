import { describe, expect, it } from "vitest";
import { formatBlocksForPrompt, splitBlocks } from "../../src/lib/domain/blocks";

/** 用固定长度的中文串，避免靠肉眼数字数导致测试脆弱 */
const long = (ch: string, n = 45) => `${ch.repeat(n)}。`;

describe("splitBlocks", () => {
  it("按空行切段并生成连续编号", () => {
    const blocks = splitBlocks(`${long("甲")}\n\n${long("乙")}`);

    expect(blocks).toHaveLength(2);
    expect(blocks[0].id).toBe("B001");
    expect(blocks[1].id).toBe("B002");
    expect(blocks[1].index).toBe(2);
  });

  it("短段落会并到相邻块，避免出现只剩标题符号的碎片块", () => {
    const blocks = splitBlocks(`一、背景\n\n${long("甲")}`);

    expect(blocks).toHaveLength(1);
    expect(blocks[0].text).toContain("一、背景");
    expect(blocks[0].text).toContain("甲");
  });

  it("超长段落按句末标点继续切分", () => {
    const sentence = "这是一句用于测试切分的长句子，大概三十个字符左右。";
    const blocks = splitBlocks(sentence.repeat(40));

    expect(blocks.length).toBeGreaterThan(1);
    for (const block of blocks) {
      expect(block.text.length).toBeLessThanOrEqual(840);
    }
  });

  it("兼容 CRLF 换行", () => {
    const blocks = splitBlocks(`${long("甲")}\r\n\r\n${long("乙")}`);

    expect(blocks).toHaveLength(2);
    expect(blocks[0].text).not.toContain("\r");
  });

  it("空输入返回空数组", () => {
    expect(splitBlocks("   \n\n  ")).toEqual([]);
  });

  it("prompt 格式化包含块编号", () => {
    const blocks = splitBlocks(long("甲"));
    expect(formatBlocksForPrompt(blocks)).toContain("[B001]");
  });
});
