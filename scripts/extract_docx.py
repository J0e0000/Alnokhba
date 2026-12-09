#!/usr/bin/env python3
"""Extract full text from the build-handover docx in document order,
including table cells, and also dump embedded images with their positions."""
import sys
from docx import Document
from docx.document import Document as _Doc
from docx.table import Table
from docx.text.paragraph import Paragraph
from docx.oxml.ns import qn

SRC = "/home/z/my-project/upload/Al-Nukhba-Edu-build-prompts-2026-12-09-d80d9d4c.docx"
OUT = "/home/z/my-project/.tmp-docx/full_text.txt"

def iter_blocks(parent):
    for child in parent.element.body.iterchildren() if isinstance(parent, _Doc) else parent._element.iterchildren():
        if child.tag == qn('w:p'):
            yield Paragraph(child, parent)
        elif child.tag == qn('w:tbl'):
            yield Table(child, parent)

doc = Document(SRC)
lines = []
img_idx = 0
for block in iter_blocks(doc):
    if isinstance(block, Paragraph):
        # detect inline images
        blips = block._element.findall('.//' + qn('a:blip'))
        txt = block.text.strip()
        for b in blips:
            img_idx += 1
            lines.append(f"[[IMAGE_{img_idx}]]")
        if txt:
            style = block.style.name if block.style is not None else ''
            prefix = f"##{style}## " if style and style.lower().startswith(('heading', 'title')) else ""
            lines.append(prefix + txt)
    else:  # Table
        for row in block.rows:
            cells = []
            seen = set()
            for cell in row.cells:
                if cell._element in seen:
                    continue
                seen.add(cell._element)
                for p in cell.paragraphs:
                    t = p.text.strip()
                    if t:
                        cells.append(t)
                for b in cell._element.findall('.//' + qn('a:blip')):
                    img_idx += 1
                    cells.append(f"[[IMAGE_{img_idx}]]")
            if cells:
                lines.append(" | ".join(cells))

text = "\n".join(lines)
open(OUT, "w", encoding="utf-8").write(text)
print("paragraph/image blocks:", len(lines), "| images:", img_idx)
print("chars:", len(text))
