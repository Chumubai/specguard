/**
 * 导出文件名：标题 + 日期。
 * 设计文档 §3.2 要求「文件名含标题与日期」，否则同一天导出会互相覆盖。
 */
export function buildExportFilename(title: string, now: number): string {
  const safe =
    title
      .replace(/[\\/:*?"<>|]/g, "_")
      .replace(/\s+/g, " ")
      .trim()
      .slice(0, 40) || "review";

  const date = new Date(now);
  const pad = (n: number) => String(n).padStart(2, "0");
  const stamp = `${date.getFullYear()}${pad(date.getMonth() + 1)}${pad(date.getDate())}`;

  return `${safe}-${stamp}.md`;
}
