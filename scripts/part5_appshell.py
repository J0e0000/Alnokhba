#!/usr/bin/env python3
"""Part 5 item 1 — AppShell navigation restructure:
- Messages tab + route hidden (data untouched; queue deep-links → Reports)
- Exams + Homework merged into «الاختبارات والواجبات» (key examsHw)
- Sessions tab removed (groups own their sessions inside Settings)
Legacy deep links (homework/exams/queue/sessionsList) keep rendering."""
import re

P = 'src/shell/AppShell.jsx'
s = open(P, encoding='utf-8').read()
miss = []

def rep(old, new, required=True):
    global s
    if old not in s:
        miss.append(old[:70]); return
    s = s.replace(old, new, 1)

# lazy imports: add the merged area; QueueArea/SessionsListArea stay on disk
# (kept, not deleted) but no longer render as standalone areas.
rep("""const QueueArea = lazySafe(() => import('../areas/QueueArea'))
const SessionsListArea = lazySafe(() => import('../areas/SessionsListArea'))""",
    """// Part 5: الرسائل (queue) والحصص (sessionsList) are no longer standalone
// tabs — the send queue lives inside Reports and sessions live inside each
// group (Settings). Their files are kept; deep links redirect below.
const ExamsHomeworkArea = lazySafe(() => import('../areas/ExamsHomeworkArea'))""")

# desktop rail: remove sessionsList/homework/exams/queue, add the merged tab
rep("""const NAV = [
  { key: 'home', label: 'نظرة عامة', labelEn: 'Overview', icon: 'grid' },
  { key: 'students', label: 'الطلاب', labelEn: 'Students', icon: 'users' },
  { key: 'groups', label: 'المجموعات', labelEn: 'Groups', icon: 'layers' },
  { key: 'sessionsList', label: 'الحصص', labelEn: 'Sessions', icon: 'calendar' },
  { key: 'homework', label: 'الواجبات', labelEn: 'Homework', icon: 'book' },
  { key: 'exams', label: 'الامتحانات', labelEn: 'Exams', icon: 'filetext' },
  { key: 'queue', label: 'الرسائل', labelEn: 'Messages', icon: 'message' },
  { key: 'reports', label: 'التقارير', labelEn: 'Reports', icon: 'chart' },
  { key: 'settings', label: 'الإعدادات', labelEn: 'Settings', icon: 'settings' },
]""",
    """const NAV = [
  { key: 'home', label: 'نظرة عامة', labelEn: 'Overview', icon: 'grid' },
  { key: 'students', label: 'الطلاب', labelEn: 'Students', icon: 'users' },
  { key: 'groups', label: 'المجموعات', labelEn: 'Groups', icon: 'layers' },
  { key: 'examsHw', label: 'الاختبارات والواجبات', labelEn: 'Exams & Homework', icon: 'filetext' },
  { key: 'reports', label: 'التقارير', labelEn: 'Reports', icon: 'chart' },
  { key: 'settings', label: 'الإعدادات', labelEn: 'Settings', icon: 'settings' },
]""")

# mobile bottom bar: sessionsList + queue out, merged tab in
rep("""const MOBILE_TABS = [
  { key: 'home', label: 'نظرة عامة', labelEn: 'Overview', icon: 'grid' },
  { key: 'students', label: 'الطلاب', labelEn: 'Students', icon: 'users' },
  { key: 'sessionsList', label: 'الحصص', labelEn: 'Sessions', icon: 'calendar' },
  { key: 'queue', label: 'الرسائل', labelEn: 'Messages', icon: 'message' },
]""",
    """const MOBILE_TABS = [
  { key: 'home', label: 'نظرة عامة', labelEn: 'Overview', icon: 'grid' },
  { key: 'students', label: 'الطلاب', labelEn: 'Students', icon: 'users' },
  { key: 'examsHw', label: 'الاختبارات والواجبات', labelEn: 'Exams & Homework', icon: 'filetext' },
  { key: 'reports', label: 'التقارير', labelEn: 'Reports', icon: 'chart' },
]""")

rep("""const MORE_SHEET_ITEMS = [
  { key: 'homework', label: 'الواجبات', labelEn: 'Homework', icon: 'book' },
  { key: 'exams', label: 'الامتحانات', labelEn: 'Exams', icon: 'filetext' },
  { key: 'reports', label: 'التقارير', labelEn: 'Reports', icon: 'chart' },
  { key: 'calls', label: 'المكالمات', labelEn: 'Calls', icon: 'layers' },
  { key: 'settings', label: 'الإعدادات', labelEn: 'Settings', icon: 'settings' },
]""",
    """const MORE_SHEET_ITEMS = [
  { key: 'examsHw', label: 'الاختبارات والواجبات', labelEn: 'Exams & Homework', icon: 'filetext' },
  { key: 'reports', label: 'التقارير', labelEn: 'Reports', icon: 'chart' },
  { key: 'calls', label: 'المكالمات', labelEn: 'Calls', icon: 'layers' },
  { key: 'settings', label: 'الإعدادات', labelEn: 'Settings', icon: 'settings' },
]""")

# activeNav mapping — workspace screens highlight the merged tab
rep("""  const activeNav = ui.area === 'session' ? 'sessionsList'
    : (ui.area === 'task' || ui.area === 'onlineExam') ? 'homework'
    : (ui.area === 'exam') ? 'exams'
    : ui.area""",
    """  const activeNav = (ui.area === 'session') ? 'groups'
    : (ui.area === 'task' || ui.area === 'onlineExam' || ui.area === 'exam'
       || ui.area === 'homework' || ui.area === 'exams') ? 'examsHw'
    : ui.area""")

# rail click: examsHw is a real area now (was openExam)
rep("if (item.key === 'exams') { ui.openExam?.({ examId: 'new' }); return }",
    "if (item.key === 'examsHw') { ui.setArea('examsHw'); return }")

# MORE_KEYS set
rep("const MORE_KEYS = new Set(['homework', 'exams', 'reports', 'calls', 'settings'])",
    "const MORE_KEYS = new Set(['reports', 'calls', 'settings'])")

# area render: merged area + legacy redirects (queue → Reports — the send
# queue lives there; sessionsList → Settings groups, which own sessions now)
rep("""            {ui.area === 'homework' && <AreaErrorBoundary area='homework'><HomeworkArea /></AreaErrorBoundary>}
            {ui.area === 'reports' && <AreaErrorBoundary area='reports'><ReportsArea /></AreaErrorBoundary>}
            {ui.area === 'calls' && <AreaErrorBoundary area='calls'><CallQueueArea /></AreaErrorBoundary>}
            {ui.area === 'queue' && <AreaErrorBoundary area='queue'><QueueArea /></AreaErrorBoundary>}
            {ui.area === 'sessionsList' && <AreaErrorBoundary area='sessionsList'><SessionsListArea /></AreaErrorBoundary>}
            {ui.area === 'settings' && <AreaErrorBoundary area='settings'><SettingsArea /></AreaErrorBoundary>}""",
    """            {(ui.area === 'examsHw' || ui.area === 'homework' || ui.area === 'exams') && <AreaErrorBoundary area='examsHw'><ExamsHomeworkArea /></AreaErrorBoundary>}
            {ui.area === 'reports' && <AreaErrorBoundary area='reports'><ReportsArea /></AreaErrorBoundary>}
            {ui.area === 'calls' && <AreaErrorBoundary area='calls'><CallQueueArea /></AreaErrorBoundary>}
            {/* Part 5: الرسائل live inside Reports — the standalone tab is
                hidden, deep links land on Reports (data untouched). */}
            {ui.area === 'queue' && <AreaErrorBoundary area='reports'><ReportsArea /></AreaErrorBoundary>}
            {/* Part 5: sessions live inside each group (Settings) — the
                standalone الحصص tab is hidden, deep links land on groups. */}
            {ui.area === 'sessionsList' && <AreaErrorBoundary area='settings'><SettingsArea /></AreaErrorBoundary>}
            {ui.area === 'settings' && <AreaErrorBoundary area='settings'><SettingsArea /></AreaErrorBoundary>}""")

# remove the now-unused HomeworkArea import (ExamsHomeworkArea replaces it as
# the list; the builder HomeworkWorkspace stays via area 'task')
rep("const HomeworkArea = lazySafe(() => import('../areas/HomeworkArea'))",
    "// Part 5: HomeworkArea's standalone tab merged into ExamsHomeworkArea — kept on disk, no longer rendered")

# queue badges in rail + bottom nav point at the hidden tab — drop them
rep("""                    {item.key === 'queue' && queueBadge > 0 && <span className="nka-railbadge">{queueBadge > 99 ? '99+' : queueBadge}</span>}
""", "")
rep("""              {item.key === 'queue' && queueBadge > 0 && <span className="nka-tabbadge">{queueBadge > 99 ? '99+' : queueBadge}</span>}
""", "")

# tour steps: homework step retargets the merged area
rep("""  { target: '[data-tour="nav-homework"]', title: 'الواجبات التفاعلية', body: 'تبويب كامل للواجبات: قوالب جاهزة (واجب 10 اختيارات، صح وغلط...) تفتح البناء بعدد أسئلة فورًا، Enter بينقلك بين الاختيارات، ومفتاح إجابات تلصقه مرة واحدة — والتصحيح تلقائي والدرجة تتسجل في الحصة الجاية.' },""",
    """  { target: '[data-tour="nav-examshw"]', title: 'الاختبارات والواجبات', body: 'تبويب واحد للاثنين: قائمة موحدة بفلتر (الكل / الاختبارات / الواجبات) وزر إنشاء واحد يسألك النوع. واجب 10 اختيارات أو صح وغلط يفتح البناء فورًا — التصحيح تلقائي والدرجة تتسجل في الحصة الجاية.' },""")
rep("""  { target: '[data-tour="nav-homework"]', title: 'Interactive homework', body: 'A full tab for homework: ready templates (10 MCQs, true/false...) open the builder instantly, Enter jumps between choices, paste the answer key once — auto-graded, and the score lands in the next session.' },""",
    """  { target: '[data-tour="nav-examshw"]', title: 'Exams & Homework', body: 'One tab for both: a single list with a type filter (All / Exams / Homework) and one create button that asks what to make. A 10-MCQ or true/false homework opens the builder instantly — auto-graded, and the score lands in the next session.' },""")

# add data-tour anchor for the merged tab (rail + mobile)
s = s.replace("""              onClick={() => ui.setArea(item.key)}
              data-tour={item.key === 'students' ? 'nav-students' : undefined}""",
"""              onClick={() => ui.setArea(item.key)}
              data-tour={item.key === 'students' ? 'nav-students' : item.key === 'examsHw' ? 'nav-examshw' : undefined}""")

open(P, 'w', encoding='utf-8').write(s)
print(('OK' if not miss else 'MISSES: ' + ' ; '.join(miss)), 'AppShell rewritten')
