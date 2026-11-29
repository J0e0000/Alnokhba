#!/usr/bin/env python3
"""unslop sweep pass 1 — strip pictograph emoji from UI strings in scoped files.
Protected: functional/regex lines, DB marker logic, content files (WhatsApp/print templates).
Every skip is reported for manual follow-up."""
import re, os

SRC = '/home/z/my-project/frontend/src'
PICTO = re.compile('[\U0001F000-\U0001FAFF\U00002600-\U000026FF\U0001F1E6-\U0001F1FF\u2705\u274C\u274E\u2B50\u2728\u26A1\u2757]')

# in-scope files for the strip sweep
FILES = [
    'lib/i18n.js',
    'lib/qrAttendance.js',
    'store/WorkspaceStore.jsx',
    'areas/HomeworkArea.jsx',
    'areas/SettingsArea.jsx',
    'areas/ReportsArea.jsx',
    'session/SessionWorkspace.jsx',
    'session/QRSessionScanner.jsx',
    'session/tabs/ReportTab.jsx',
    'session/tabs/AttendanceTab.jsx',
    'session/tabs/ExamsTab.jsx',
    'session/tabs/InteractionHomeworkTab.jsx',
    'components/TeacherNotificationCenter.jsx',
    'components/AdminAuditLogsPanel.jsx',
    'components/MessageQueueModal.jsx',
    'components/AnnouncementsModal.jsx',
    'components/TemplatesModal.jsx',
    'components/AdminBackupsPanel.jsx',
    'components/AdminTeamsPanel.jsx',
    'components/AdminTeamRenewModal.jsx',
    'components/AdminSupportAccessModal.jsx',
    'pages/AdminDashboard.jsx',
    'components/EmailConfigModal.jsx',
    'components/ReportStudioModal.jsx',
    'components/SettingsModal.jsx',
    'components/StudentModal.jsx',
    'components/QuizQuestionsEditor.jsx',
    'components/LineTemplateEditor.jsx',
    'components/RecipientPickerModal.jsx',
    'components/CustomMessageModal.jsx',
    'exams/ExamWorkspace.jsx',
    'exams/OnlineExamWorkspace.jsx',
    'exams/printExam.js',
    'exams/PublicQRPage.jsx',
    'homework/HomeworkWorkspace.jsx',
    'pages/PublicQRPage.jsx',
    'pages/PublicHomeworkPage.jsx',
    'home/HomePage.jsx',
]

# lines containing these are functional — never touch
PROTECT = ['.replace(', '.test(', '.includes(', '.startsWith(', "like(", 'MARKER',
           '.match(', 'matchAll', '.split(', 'RegExp']
# i18n keys whose emoji live mid-string after 'روح ' etc. — plain strip handles them

def strip_line(l):
    """remove pictograph + ONE following space (or preceding space at line end)"""
    out = l
    # emoji followed by space → drop emoji+space (loop for multiples)
    prev = None
    while prev != out:
        prev = out
        out = re.sub(PICTO.pattern + r'[ \t]+', '', out, count=1) if PICTO.search(out) else out
        if PICTO.search(out):
            # emoji not followed by space (e.g., end of string or before punctuation)
            out = re.sub(r'[ \t]+' + PICTO.pattern, '', out, count=1) if PICTO.search(out) else out
        # emoji directly followed by non-space (like ⚠️ فشل with VS16)
    # any leftover pictographs (with VS16 etc.)
    out = re.sub(PICTO.pattern + r'\uFE0F?', '', out)
    return out

total_changed, total_skipped = 0, 0
for rel in FILES:
    path = os.path.join(SRC, rel)
    lines = open(path, encoding='utf-8').read().splitlines(keepends=True)
    changed, skipped, notes = 0, 0, []
    for i, l in enumerate(lines):
        if not PICTO.search(l):
            continue
        if any(p in l for p in PROTECT):
            skipped += 1
            notes.append(f'  SKIP:{i+1}: {l.strip()[:110]}')
            continue
        new = strip_line(l)
        if new != l:
            lines[i] = new
            changed += 1
        else:
            skipped += 1
            notes.append(f'  NOSTRIP:{i+1}: {l.strip()[:110]}')
    if changed:
        open(path, 'w', encoding='utf-8').write(''.join(lines))
    print(f'{rel}: changed={changed} skipped={skipped}')
    for n in notes[:6]:
        print(n)
    total_changed += changed
    total_skipped += skipped
print(f'\nTOTAL changed={total_changed} skipped={total_skipped}')
