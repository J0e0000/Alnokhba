#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""Hotfix: Arabic-Indic display digits → Latin (owner rule: Latin numerals
everywhere). Functional converters (helpers.js digit normalize, hwQuiz.js
AR_DIGITS parser) are intentionally NOT touched — they're data handling."""
import pathlib

AR = '٠١٢٣٤٥٦٧٨٩'
LATIN = '0123456789'

FILES = [
    '/home/z/my-project/alnokhba/frontend/src/lib/insights/engine.js',
    '/home/z/my-project/alnokhba/frontend/src/lib/insights/pipeline.js',
    '/home/z/my-project/alnokhba/frontend/src/lib/reportBuilders.js',
    '/home/z/my-project/alnokhba/frontend/src/demo/demoClient.js',
    '/home/z/my-project/alnokhba/frontend/src/exams/demoClient.js',
    '/home/z/my-project/alnokhba/frontend/src/components/AdminBackupsPanel.jsx',
    '/home/z/my-project/alnokhba/frontend/src/components/AdminTeamRenewModal.jsx',
    '/home/z/my-project/alnokhba/frontend/src/components/InsightsReport.jsx',
    '/home/z/my-project/alnokhba/frontend/src/areas/AnalyticsArea.jsx',
    '/home/z/my-project/alnokhba/frontend/src/areas/InsightsArea.jsx',
    '/home/z/my-project/alnokhba/frontend/src/areas/StudentsArea.jsx',
]
TRANS = str.maketrans(AR, LATIN)
for p in FILES:
    f = pathlib.Path(p)
    t = f.read_text(encoding='utf-8')
    n = sum(t.count(c) for c in AR)
    if n:
        f.write_text(t.translate(TRANS), encoding='utf-8')
    print(f'{f.name}: {n} Arabic-Indic digits converted')
print('done')
