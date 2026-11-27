import sys
from docx import Document
from docx.table import Table
from docx.text.paragraph import Paragraph

src = r"E:\Codex\SpecGuard_AI需求审阅项目执行方案.docx"
out = r"E:\DsWork\SpecGuard\docs\source-plan.txt"

doc = Document(src)
lines = []
body = doc.element.body
for child in body.iterchildren():
    tag = child.tag.split('}')[-1]
    if tag == 'p':
        p = Paragraph(child, doc)
        text = p.text.strip()
        style = p.style.name if p.style is not None else ''
        if text:
            prefix = ''
            if style.lower().startswith('heading') or style in ('Title',):
                prefix = '#' * max(1, int(''.join(ch for ch in style if ch.isdigit()) or 1)) + ' '
            lines.append(prefix + text)
    elif tag == 'tbl':
        t = Table(child, doc)
        lines.append('[TABLE]')
        for row in t.rows:
            cells = []
            for c in row.cells:
                cells.append(' '.join(c.text.split()))
            lines.append(' | '.join(cells))
        lines.append('[/TABLE]')

import os
os.makedirs(os.path.dirname(out), exist_ok=True)
with open(out, 'w', encoding='utf-8') as f:
    f.write('\n'.join(lines))
print(f"chars={sum(len(x) for x in lines)} lines={len(lines)}")
