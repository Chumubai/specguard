import { describe, expect, it } from "vitest";
import { locateQuote, normalize, normalizeWithMap } from "../../src/lib/domain/quote";

describe("normalizeWithMap", () => {
  it("折叠空白与全角空格，并保持下标映射可反查", () => {
    const input = "Ａ公司　尽快   上线";
    const { text, map } = normalizeWithMap(input);

    expect(text).toBe("A公司 尽快 上线");
    expect(map).toHaveLength(text.length);
    // 每个映射必须落在原文字符边界内
    for (const index of map) {
      expect(index).toBeGreaterThanOrEqual(0);
      expect(index).toBeLessThan(input.length);
    }
  });

  it("删除零宽字符", () => {
    expect(normalize("尽快\u200b上线")).toBe("尽快上线");
  });

  it("去掉首尾空白", () => {
    expect(normalize("   内容   ")).toBe("内容");
  });
});

describe("locateQuote", () => {
  const block = "系统应在用户提交后尽快给出结果，超时时间最多 30 秒。";

  it("返回的区间能在原文中切片出引用", () => {
    const located = locateQuote(block, "尽快给出结果");
    expect(located).not.toBeNull();
    expect(block.slice(located!.start, located!.end)).toBe("尽快给出结果");
  });

  it("容忍空格与全角差异", () => {
    const located = locateQuote(block, "超时时间最多  30 秒");
    expect(located).not.toBeNull();
    expect(block.slice(located!.start, located!.end)).toBe("超时时间最多 30 秒");
  });

  it("原文不存在时返回 null（不能做近似匹配）", () => {
    expect(locateQuote(block, "系统应在提交后立即返回")).toBeNull();
  });

  it("代理对（emoji）的终点不截断半个字符", () => {
    const withEmoji = "上线时间待定🙂系统应尽快给出结果";
    const located = locateQuote(withEmoji, "待定🙂系统");
    expect(located).not.toBeNull();
    expect(withEmoji.slice(located!.start, located!.end)).toBe("待定🙂系统");
  });

  it("空引用返回 null", () => {
    expect(locateQuote(block, "   ")).toBeNull();
  });
});
