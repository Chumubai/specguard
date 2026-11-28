import { describe, expect, it } from "vitest";
import { buildExportFilename } from "../../src/lib/domain/filename";

const DAY = new Date(2026, 10, 28, 10, 30).getTime(); // 本地时间 2026-11-28

describe("导出文件名", () => {
  it("标题 + 日期", () => {
    expect(buildExportFilename("活动配置需求", DAY)).toBe("活动配置需求-20261128.md");
  });

  it("替换文件名非法字符并折叠空白", () => {
    expect(buildExportFilename('活动/配置: "终版"', DAY)).toBe("活动_配置_ _终版_-20261128.md");
  });

  it("过长标题截断到 40 字符", () => {
    const filename = buildExportFilename("需".repeat(60), DAY);
    expect(filename).toBe(`${"需".repeat(40)}-20261128.md`);
  });

  it("空标题回退到 review", () => {
    expect(buildExportFilename("   ", DAY)).toBe("review-20261128.md");
  });
});
