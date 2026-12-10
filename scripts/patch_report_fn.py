#!/usr/bin/env python3
"""Replace the old generateStudentReportPDF in qrPdfWhatsApp.js with the
clear-by-design rebuild (scripts/new_student_report_fn.js)."""
import re

TARGET = '/home/z/my-project/frontend/src/lib/qrPdfWhatsApp.js'
NEW_FN = '/home/z/my-project/scripts/new_student_report_fn.js'

with open(TARGET, 'r', encoding='utf-8') as f:
    lines = f.readlines()

with open(NEW_FN, 'r', encoding='utf-8') as f:
    new_text = f.read()

# Locate the JSDoc start: the line before " * Generate a themed PDF report for a student"
marker = None
for i, line in enumerate(lines):
    if 'Generate a themed PDF report for a student' in line:
        marker = i
        break
assert marker is not None, 'start marker not found'
start = marker
while start > 0 and lines[start].strip() != '/**':
    start -= 1
assert lines[start].strip() == '/**', f'JSDoc opener not found above line {marker}'

# Locate the function end: console.error('Failed to generate student report PDF:'...
err_idx = None
for i in range(start, len(lines)):
    if "console.error('Failed to generate student report PDF:'" in lines[i]:
        err_idx = i
        break
assert err_idx is not None, 'error-log marker not found'
end = None
for i in range(err_idx, min(err_idx + 8, len(lines))):
    if lines[i].rstrip('\n') == '}':
        end = i
        break
assert end is not None, 'function closing brace not found'
assert lines[end - 1].strip() == '}', f'unexpected tail before end: {lines[end-1]!r}'

print(f'Replacing lines {start + 1}..{end + 1} '
      f'({end - start + 1} lines) with the new implementation ({len(new_text.splitlines())} lines)')

new_lines = lines[:start] + [new_text] + lines[end + 1:]
with open(TARGET, 'w', encoding='utf-8') as f:
    f.writelines(new_lines)
print('OK — function replaced')
