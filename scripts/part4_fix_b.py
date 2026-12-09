#!/usr/bin/env python3
"""Part 4 fixes — part B: Calls page, homework hub, overview, exams, settings."""
import re

def patch(path, pairs):
    s = open(path, encoding='utf-8').read()
    misses = []
    for old, new in pairs:
        if old not in s:
            misses.append(old[:70])
            continue
        s = s.replace(old, new)
    open(path, 'w', encoding='utf-8').write(s)
    print(("OK  " if not misses else "PART") , path, ("| misses: " + " ; ".join(misses)) if misses else "")

# ── CallQueueArea.jsx (item 5) ──────────────────────────────────────────────
patch('src/components/CallQueueArea.jsx', [
    # page title → «المكالمات» / "Calls"
    ("<h1 className=\"text-lg font-black m-0\">{isArabic ? 'قائمة الاتصال' : 'Calling queue'}</h1>",
     "<h1 className=\"text-lg font-black m-0\">{isArabic ? 'المكالمات' : 'Calls'}</h1>"),
    # pending header — the count line points at «نظرة عامة»
    ("{isArabic ? `إجراءات معلقة (${pendingActions.length}) — نفس عدّ الرئيسية` : `Pending actions (${pendingActions.length}) — matches Home`}",
     "{isArabic ? `الإجراءات المعلقة (${pendingActions.length}) — نفس العدد الظاهر في «نظرة عامة».` : `Pending actions (${pendingActions.length}) — the same number shown in Overview.`}"),
    # the explainer sentence
    ("'اللي بتعدادهم الرئيسية كإجراءات معلقة — نفس القايمة هنا بإجراءات: اتصال، واتساب، فتح الحصة، أو إضافتهم لقائمة الاتصال.'",
     "'هي نفس الإجراءات المعلقة. من هنا تقدر تتصل أو تبعت واتساب أو تفتح الحصة.'"),
    ("'The same actions Home counts as pending — here each one is callable, messageable, or addable to the queue.'",
     "'The same actions Overview counts as pending — here each one is callable, messageable, or addable to the queue.'"),
    # recorded-attendance wording
    ("'حضوره لم يُرصد في حصة اليوم — سجل حضوره أو اتصل للاستئناس'",
     "'لم يُسجَّل حضوره في حصة اليوم — سجّل حضوره أو اتصل للاطمئنان'"),
    # live list label
    ("{isArabic ? `القائمة الحية (${liveCount})` : `Live (${liveCount})`}",
     "{isArabic ? `القائمة الحالية (${liveCount})` : `Current (${liveCount})`}"),
    # empty state
    ("'القائمة فاضية — ضيف طلاب وابدأ.'", "'القائمة فاضية. أضف طلاب وابدأ.'"),
    ("'Queue is empty — add students and start.'", "'The list is empty. Add students and start.'"),
    # phone fallback
    ("'بلا رقم متاح' : 'no phone'", "'لا يوجد رقم' : 'no phone'"),
    ("'بلا رقم' : 'no phone'", "'لا يوجد رقم' : 'no phone'"),
])

# ── HomeworkArea.jsx (items 1, 2, 4, 6) ─────────────────────────────────────
patch('src/areas/HomeworkArea.jsx', [
    # AR kicker instead of stray English
    ("<div className=\"nk-ws-muted text-[.62rem] font-black tracking-widest mb-1\">HOMEWORK HUB</div>",
     "<div className=\"nk-ws-muted text-[.62rem] font-black tracking-widest mb-1\">{isArabic ? 'مركز الواجبات' : 'HOMEWORK HUB'}</div>"),
    # server-side marking wording
    ("واجبات اختيار الإجابة تتحصح لوحدها على السيرفر", "واجبات اختيار الإجابة تتصحّح لوحدها على السيرفر"),
    # page tour button: «؟ شرح» → «شرح الصفحة»
    ("title={isArabic ? 'شرح سريع' : 'Quick tutorial'}>؟ {isArabic ? 'شرح' : 'Tour'}",
     "title={isArabic ? 'شرح الصفحة' : 'Tour'}>{isArabic ? 'شرح الصفحة' : 'Tour'}"),
    # stat cell: % moves from the label into the value
    ("<small>{isArabic ? 'المتوسط العام %' : 'Overall avg %'}</small><b>{stats.avg != null ? stats.avg : '—'}</b>",
     "<small>{isArabic ? 'المتوسط العام' : 'Overall average'}</small><b>{stats.avg != null ? `${stats.avg}%` : '—'}</b>"),
    # create button: normal + (not the full-width ＋)
    ("＋ {isArabic ? 'واجب جديد' : 'New homework'}", "+ {isArabic ? 'واجب جديد' : 'New homework'}"),
    # hardest-homework line — exact sentences from the brief
    ("? `أعلى واجب صعوبة: «${hardest.t.title}» — متوسط ${hardest.m.avg}% بس من ${hardest.m.solved} حلّوه. حطه في فريق التحليل قبل الحصة الجاية.`",
     "? `أصعب واجب: «${hardest.t.title}». المتوسط ${hardest.m.avg}% (${hardest.m.solved === 1 ? 'طالب واحد فقط حلّه' : `${hardest.m.solved} طلاب حلّوه`}). راجعه في فريق التحليل قبل الحصة الجاية.`"),
    (": `Hardest homework: \"${hardest.t.title}\" — only ${hardest.m.avg}% average. Review it before the next session.`",
     ": `Hardest homework: \"${hardest.t.title}\": ${hardest.m.avg}% average (${hardest.m.solved === 1 ? '1 student' : `${hardest.m.solved} students`}). Review it in Insights before the next session.`"),
])

# ── HomePage.jsx (items 1, 3, 4, 7) ─────────────────────────────────────────
patch('src/home/HomePage.jsx', [
    # weekday strip: الاثنين + EN day names for the EN heading
    ("const AR_WD_FULL = ['الأحد', 'الإثنين', 'الثلاثاء', 'الأربعاء', 'الخميس', 'الجمعة', 'السبت']",
     "const AR_WD_FULL = ['الأحد', 'الاثنين', 'الثلاثاء', 'الأربعاء', 'الخميس', 'الجمعة', 'السبت']\nconst EN_WD_FULL = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday']"),
    ("(ar ? `حصص يوم ${AR_WD_FULL[selectedWeekday]}` : `Sessions · ${AR_WD_FULL[selectedWeekday]}`)",
     "(ar ? `حصص يوم ${AR_WD_FULL[selectedWeekday]}` : `Sessions · ${EN_WD_FULL[selectedWeekday]}`)"),
    # submitted term: «سلّموا» not «حلّوا»
    ("حلّوه", "سلّموه"),
    ("حلّوا", "سلّموا"),
    # recorded-attendance wording on the session card + bidi isolation
    ("{s.marked}/{s.studentCount} {ar ? 'مرصد' : 'marked'}",
     "<span dir=\"ltr\" style={{ unicodeBidi: 'isolate' }}>{s.marked}/{s.studentCount}</span> {ar ? 'تم تسجيل حضورهم' : 'recorded'}"),
    # session card time: 12-hour + isolated (bidi jumble at 390px)
    ("{s.time ? AR_TIME(s.time) : ''}",
     "{s.time ? <span dir=\"ltr\" style={{ unicodeBidi: 'isolate' }}>{formatLessonTime(s.time, ar)}</span> : ''}"),
    # create buttons: normal + and the consistent names
    ("＋ {ar ? 'إنشاء امتحان منفصل' : 'New exam'}", "+ {ar ? 'امتحان جديد' : 'New exam'}"),
    ("＋ {ar ? 'إنشاء امتحان' : 'New exam'}", "+ {ar ? 'امتحان جديد' : 'New exam'}"),
    ("＋ {ar ? 'أضف أول طالب' : 'Add your first student'}", "+ {ar ? 'أضف أول طالب' : 'Add your first student'}"),
])
# import formatLessonTime
s = open('src/home/HomePage.jsx', encoding='utf-8').read()
if 'formatLessonTime' in s and 'formatLessonTime }' not in s.split("from '../lib/helpers'")[0]:
    s = s.replace("import { sessionDisplayState } from '../lib/sessionWindow'",
                  "import { sessionDisplayState } from '../lib/sessionWindow'\nimport { formatLessonTime } from '../lib/helpers'")
open('src/home/HomePage.jsx', 'w', encoding='utf-8').write(s)
print("HomePage imports checked")

# ── ExamWorkspace.jsx (item 4) ──────────────────────────────────────────────
s = open('src/exams/ExamWorkspace.jsx', encoding='utf-8').read()
s = s.replace("{isArabic ? 'إنشاء امتحان منفصل' : 'Create standalone exam'}", "{isArabic ? 'امتحان جديد' : 'New standalone exam'}")
s = s.replace("{isArabic ? 'امتحان منفصل' : 'Standalone exam'}", "{isArabic ? 'امتحان مستقل' : 'Standalone exam'}")
s = s.replace('امتحان منفصل', 'امتحان مستقل')
s = s.replace('الامتحانات المنفصلة', 'الامتحانات المستقلة')
s = s.replace('＋ {isArabic ? \'قسم\' : \'Add section\'}', "+ {isArabic ? 'قسم' : 'Add section'}")
s = s.replace('＋ {isArabic ? \'تقدير\' : \'Add grade\'}', "+ {isArabic ? 'تقدير' : 'Add grade'}")
open('src/exams/ExamWorkspace.jsx', 'w', encoding='utf-8').write(s)
print("patched ExamWorkspace")

# sweep remaining «منفصل» visible strings app-wide (exams + home + reports)
for f in ['src/areas/ReportsArea.jsx', 'src/session/tabs/ReportTab.jsx', 'src/exams/printExam.js', 'src/lib/i18n.js', 'src/exams/OnlineExamWorkspace.jsx']:
    try:
        s = open(f, encoding='utf-8').read()
    except FileNotFoundError:
        continue
    before = s
    s = s.replace('امتحان منفصل', 'امتحان مستقل').replace('امتحانات منفصلة', 'امتحانات مستقلة').replace('الامتحانات المنفصلة', 'الامتحانات المستقلة')
    if s != before:
        open(f, 'w', encoding='utf-8').write(s)
        print("منفصل→مستقل in", f)

# ── SessionsListArea.jsx (uses its own fmtTime + week strip) ────────────────
s = open('src/areas/SessionsListArea.jsx', encoding='utf-8').read()
s = s.replace("import { sessionDisplayState } from '../lib/sessionWindow'",
              "import { sessionDisplayState } from '../lib/sessionWindow'\nimport { formatLessonTime } from '../lib/helpers'")
s = s.replace("const fmtTime = (t) => {", "const fmtTime = (t) => formatLessonTime(t, true) || ''\nconst _oldFmtTime = (t) => {")
open('src/areas/SessionsListArea.jsx', 'w', encoding='utf-8').write(s)
print("SessionsListArea time formatter swapped")

# ── SettingsArea.jsx (items 3, 10 + bidi line) ──────────────────────────────
s = open('src/areas/SettingsArea.jsx', encoding='utf-8').read()
s = s.replace("{isArabic ? `معاد ${i + 1}` : `Slot ${i + 1}`}",
              "{isArabic ? `الموعد ${i + 1}${i === 0 ? ' (الأساسي)' : ''}` : `Slot ${i + 1}${i === 0 ? ' (primary)' : ''}`}")
s = s.replace("'معاد إضافي للمجموعة'", "'موعد إضافي للمجموعة'")
s = s.replace("'مواعيد المصدر تنضم لمواعيد الهدف: المجموعة الموحدة بمعادين (أو أكثر).'",
              "'مواعيد المصدر تنضم لمواعيد الهدف: المجموعة الموحدة بموعدين (أو أكثر).'")
# schedule summary line: 12-hour time + isolated so «الأحد 16:30:00» never jumbles
s = s.replace(
    ".map((r) => `${WEEKDAYS[Number(r.weekday)]} ${r.lesson_time || ''}`.trim()).join(' · ')",
    ".map((r) => `${WEEKDAYS[Number(r.weekday)]} ${r.lesson_time ? formatLessonTime(r.lesson_time, isArabic) : ''}`.trim()).join(' · ')")
s = s.replace(
    "|| (meta.day !== undefined && meta.day !== '' ? `${WEEKDAYS[Number(meta.day)]} ${meta.time || ''}` : '—')",
    "|| (meta.day !== undefined && meta.day !== '' ? `${WEEKDAYS[Number(meta.day)]} ${meta.time ? formatLessonTime(meta.time, isArabic) : ''}` : '—')")
if 'formatLessonTime' in s and "formatLessonTime" not in s.split("from '../lib/helpers'")[0]:
    s = s.replace("import { gradeLabel", "import { formatLessonTime, gradeLabel", 1) if "from '../lib/helpers'" in s and 'gradeLabel' in s else s
open('src/areas/SettingsArea.jsx', 'w', encoding='utf-8').write(s)
print("patched SettingsArea")

# ── AppShell tour step: الإجراءات المعلقة term already consistent; nudge AR check
s = open('src/components/FeatureNudgeBanner.jsx', encoding='utf-8').read()
s = s.replace("text: 'جربت تجهز كروت QR جاهزة للطباعة لطلابك؟'", "text: 'جربت تجهز بطاقات QR جاهزة للطباعة لطلابك؟'")
open('src/components/FeatureNudgeBanner.jsx', 'w', encoding='utf-8').write(s)
print("patched FeatureNudgeBanner")

print("part B done")
