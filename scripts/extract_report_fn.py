#!/usr/bin/env python3
"""Extract the REAL shipped functions from qrPdfWhatsApp.js + the new
generateStudentReportPDF into a standalone ESM test module, so the browser
harness exercises exactly the logic that ships (only jsPDF/html2canvas
imports are shimmed to local node_modules ESM builds)."""
import re

SRC = '/home/z/my-project/frontend/src/lib/qrPdfWhatsApp.js'
NEW_FN = '/home/z/my-project/scripts/new_student_report_fn.js'
OUT = '/home/z/my-project/scripts/_report_fn_test.mjs'

src = open(SRC, encoding='utf-8').read()

def extract(name, text=src):
    # match `function name(...)` or `export function name(...)` — skip the
    # balanced parameter parens FIRST, then walk the body's balanced braces
    # (default params like `student = {}` would otherwise stop the walk).
    m = re.search(r'(?:export )?function ' + re.escape(name) + r'\s*\(', text)
    assert m, f'{name} not found'
    i = text.index('(', m.end() - 1)
    depth = 0
    j = i
    while j < len(text):
        if text[j] == '(':
            depth += 1
        elif text[j] == ')':
            depth -= 1
            if depth == 0:
                break
        j += 1
    # first '{' after the parameter list opens the body
    while j < len(text) and text[j] != '{':
        j += 1
    assert j < len(text), f'{name}: body not found'
    depth = 0
    k = j
    while k < len(text):
        if text[k] == '{':
            depth += 1
        elif text[k] == '}':
            depth -= 1
            if depth == 0:
                return text[m.start():k + 1]
        k += 1
    raise AssertionError(f'{name} braces unbalanced')

names = ['escapeReportHtml', '_attendanceNarrative', '_performanceNarrative',
         'getReportTemplateValues', '_getRank', '_getPosition', 'buildTextReport']

parts = [
    "import html2canvas from '/scripts/_vendor/html2canvas.bundle.mjs'",
    "import { jsPDF } from '/scripts/_vendor/jspdf.bundle.mjs'",
    'const loadJsPDF = async () => jsPDF',
]
for n in names:
    parts.append(extract(n))

new_fn = open(NEW_FN, encoding='utf-8').read()
# strip the JSDoc comment block at the top of the new fn file for the module
new_fn = re.sub(r'^/\*\*.*?\*/\s*', '', new_fn, count=1, flags=re.S)
# the browser harness has no bare-specifier resolution — html2canvas comes
# from the module-top static import, so the dynamic import line is dropped
new_fn = new_fn.replace("const html2canvas = (await import('html2canvas-pro')).default\n", '')
parts.append(new_fn)
parts.append('window.generateStudentReportPDF = generateStudentReportPDF')

open(OUT, 'w', encoding='utf-8').write('\n\n'.join(parts))
print('wrote', OUT, 'with', len(parts), 'parts')
