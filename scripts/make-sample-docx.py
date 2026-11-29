"""
生成用于手动测试的 DOCX 需求样本，并导出等价的纯文本。

首版应用只收纯文本（D11：PDF/Word 解析在 P1），所以：
- .docx 留给后续手动测试 / 未来解析功能
- .txt 是本次审阅实际使用的输入，内容与 docx 一致
"""
import os

from docx import Document

OUT_DIR = os.path.join("data", "samples")
DOCX_PATH = os.path.join(OUT_DIR, "activity-admin-prd.docx")
TXT_PATH = os.path.join(OUT_DIR, "activity-admin-prd.txt")


def build() -> Document:
    doc = Document()
    doc.add_heading("活动配置后台需求说明书", level=0)
    doc.add_paragraph("版本：v1.2　日期：2026-11-29　作者：运营平台组")

    doc.add_heading("1 背景", level=1)
    doc.add_paragraph(
        "运营同学需要在活动上线前独立完成页面配置，不再依赖开发同学临时改代码。"
        "目前每次活动平均需要 2 天排期。"
    )

    doc.add_heading("2 目标用户", level=1)
    doc.add_paragraph("运营专员。活动上线前需要自己完成页面配置、奖品配置和投放规则。")

    doc.add_heading("3 功能需求", level=1)
    doc.add_paragraph("3.1 活动管理")
    doc.add_paragraph("支持创建、编辑、复制活动。活动创建后应尽快生效，最迟不超过 5 分钟。")
    doc.add_paragraph("3.2 页面配置")
    doc.add_paragraph("提供可视化编辑器，运营可以调整标题、图片和文案。编辑体验要流畅，界面要美观。")
    doc.add_paragraph("3.3 奖品配置")
    doc.add_paragraph("支持配置奖品名称、库存和中奖概率。所有奖品必须同时支持线上和线下发放。")
    doc.add_paragraph("3.4 投放规则")
    doc.add_paragraph("可以按用户标签、地区、时间段投放。如果用户不满足条件，给出提示。")
    doc.add_paragraph("3.5 数据看板")
    doc.add_paragraph("展示活动曝光、参与和中奖数据，支持导出。")

    doc.add_heading("4 非功能需求", level=1)
    doc.add_paragraph("系统应该稳定，能够支撑大促期间的流量。接口响应要及时。")
    doc.add_paragraph("活动创建后应尽快生效。")

    doc.add_heading("5 兼容性", level=1)
    doc.add_paragraph("PC 端 Chrome、Edge 浏览器，窗口宽度不小于 1366 像素。")

    doc.add_heading("6 上线计划", level=1)
    doc.add_paragraph("先灰度 10% 用户，再全量。灰度期间需要关注核心指标。")

    return doc


def main() -> None:
    os.makedirs(OUT_DIR, exist_ok=True)
    doc = build()
    doc.save(DOCX_PATH)

    paragraphs = [p.text.strip() for p in doc.paragraphs if p.text.strip()]
    with open(TXT_PATH, "w", encoding="utf-8") as f:
        f.write("\n\n".join(paragraphs))

    print(f"docx={DOCX_PATH} bytes={os.path.getsize(DOCX_PATH)}")
    print(f"txt={TXT_PATH} chars={len(open(TXT_PATH, encoding='utf-8').read())}")


if __name__ == "__main__":
    main()
