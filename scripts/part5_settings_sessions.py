#!/usr/bin/env python3
"""Part 5 — Sessions merge into Groups: each group row in Settings gets an
expandable «حصص المجموعة» section (schedule chips, today's start/open
button, latest-attendance summary). The standalone Sessions tab is gone
(AppShell); start/end + attendance keep living in the session workspace the
button opens, and the 6-hour auto-close rule (sessionWindow.js) is untouched."""

P = 'src/areas/SettingsArea.jsx'
s = open(P, encoding='utf-8').read()
miss = []

def rep(old, new):
    global s
    if old not in s:
        miss.append(old[:70]); return
    s = s.replace(old, new, 1)

rep("import { formatLessonTime, gradeLabel, stageCategoryLabel } from '../lib/helpers'",
    "import { formatLessonTime, gradeLabel, stageCategoryLabel, studentInGroup } from '../lib/helpers'")

rep("  const [editingGroup, setEditingGroup] = useState(null) // group name being edited",
    """  const [editingGroup, setEditingGroup] = useState(null) // group name being edited
  // Part 5 — sessions merged into groups: which group's sessions panel is open
  const [sessionsOpen, setSessionsOpen] = useState({})""")

# toggle button in the row actions (before the pencil)
rep("""                <span className="flex gap-1.5">
                  <button
                    className="btn-ghost !min-h-0 rounded-lg px-2.5 py-1.5 text-[.68rem] font-extrabold"
                    onClick={() => startGroupEdit(g)}
                    title={isArabic ? 'تعديل الاسم والمرحلة والموعد' : 'Edit name, stage & schedule'}
                  ><Icon name="pencil" size={14} /></button>""",
    """                <span className="flex gap-1.5">
                  <button
                    className="btn-ghost !min-h-0 rounded-lg px-2.5 py-1.5 text-[.68rem] font-extrabold"
                    onClick={() => setSessionsOpen((p) => ({ ...p, [g]: !p[g] }))}
                    title={isArabic ? 'حصص المجموعة: الجدول، بدء الحصة، والحضور' : 'Group sessions: schedule, start, attendance'}
                  ><Icon name="calendar" size={14} /></button>
                  <button
                    className="btn-ghost !min-h-0 rounded-lg px-2.5 py-1.5 text-[.68rem] font-extrabold"
                    onClick={() => startGroupEdit(g)}
                    title={isArabic ? 'تعديل الاسم والمرحلة والموعد' : 'Edit name, stage & schedule'}
                  ><Icon name="pencil" size={14} /></button>""")

# wrap the non-editing row in a fragment + append the sessions panel
rep("""            return (
              <div key={g} className="nk-row nk-ctx-target" {...triggerProps(() => groupMenuItems(g), g)}>
                <span className="min-w-0">
                  <b className="truncate">{g}</b>""",
    """            const groupSlots = (ws.groupSchedule || []).filter((r) => r.group_name === g)
              .sort((a, b) => Number(a.weekday) - Number(b.weekday))
            const todaySlot = groupSlots.find((r) => Number(r.weekday) === new Date().getDay())
            const groupStudentIds = new Set(ws.students.filter((st) => studentInGroup(st, g)).map((st) => st.id))
            const groupAttRows = (ws.allAttendance || []).filter((r) => groupStudentIds.has(r.student_id))
            const lastAttAt = groupAttRows.reduce((mx, r) => Math.max(mx, new Date(r.recorded_at || 0).getTime() || 0), 0)
            const lastAttRows = lastAttAt ? groupAttRows.filter((r) => Math.abs(new Date(r.recorded_at || 0).getTime() - lastAttAt) < 12 * 3600 * 1000) : []
            const attSummary = lastAttAt ? {
              label: new Date(lastAttAt).toLocaleDateString(isArabic ? 'ar-EG-u-nu-latn' : 'en-GB', { weekday: 'long', day: 'numeric', month: 'short' }),
              present: lastAttRows.filter((r) => r.status === 'حاضر').length,
              total: lastAttRows.length,
            } : null
            return (
              <div key={g} className="grid gap-1.5">
              <div className="nk-row nk-ctx-target" {...triggerProps(() => groupMenuItems(g), g)}>
                <span className="min-w-0">
                  <b className="truncate">{g}</b>""")

# close the wrapper + panel right after the row's closing div
rep("""                  ><Icon name="trash" size={14} /></button>
                </span>
              </div>
            )
          })}""",
    """                  ><Icon name="trash" size={14} /></button>
                </span>
              </div>
              {sessionsOpen[g] && (
                <div className="nk-row !block w-full" style={{ background: 'var(--brand-gold-surface, rgba(246,241,228,.6))' }} data-tour="group-sessions">
                  <div className="flex items-center gap-2 flex-wrap">
                    <b className="text-[.78rem]">{isArabic ? 'حصص المجموعة' : 'Group sessions'}</b>
                    {todaySlot ? (
                      <button
                        className="btn-navy !min-h-0 rounded-lg px-3 py-1.5 text-[.7rem] font-extrabold ms-auto"
                        onClick={() => ui.openSession({ groupId: g })}
                      >
                        {isArabic ? 'بدء / فتح حصة اليوم' : 'Start / open today’s session'}
                      </button>
                    ) : (
                      <span className="text-[.7rem] text-fg-muted ms-auto">{isArabic ? 'مفيش حصة النهاردة' : 'No session today'}</span>
                    )}
                  </div>
                  <div className="text-[.72rem] text-fg-muted mt-1.5">
                    {attSummary
                      ? `${isArabic ? 'آخر تسجيل حضور' : 'Last attendance'}: ${attSummary.label} — ${attSummary.present} ${isArabic ? 'حاضر من' : 'present of'} ${attSummary.total}`
                      : (isArabic ? 'لا تسجيلات حضور بعد — ابدأ حصة وسجّل الحضور منها.' : 'No attendance yet — start a session and record it there.')}
                  </div>
                  <div className="flex gap-1.5 flex-wrap mt-2">
                    {groupSlots.length === 0 && <span className="text-[.7rem] text-fg-muted">{isArabic ? 'لا مواعيد مسجلة — عدّل المجموعة وحدد المواعيد.' : 'No scheduled slots — edit the group to add them.'}</span>}
                    {groupSlots.map((r, i) => (
                      <span key={i} className="nk-pill nk-pill-neutral !text-[.66rem]">
                        {isArabic ? 'الأحد الاثنين الثلاثاء الأربعاء الخميس الجمعة السبت'.split(' ')[Number(r.weekday)] : ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'][Number(r.weekday)]}
                        {r.lesson_time ? ` · ${formatLessonTime(r.lesson_time, isArabic)}` : ''}
                      </span>
                    ))}
                  </div>
                  <div className="text-[.68rem] text-fg-muted mt-2">
                    {isArabic
                      ? 'البداية والإنهاء والحضور من مساحة الحصة نفسها — الحصة المفتوحة بتتقفل لوحدها بعد 6 ساعات من نهاية موعدها.'
                      : 'Start, end and attendance live in the session workspace — an open session auto-closes 6 hours after its scheduled end.'}
                  </div>
                </div>
              )}
              </div>
            )
          })}""")

open(P, 'w', encoding='utf-8').write(s)
print(('OK' if not miss else 'MISSES: ' + ' ; '.join(miss)), 'SettingsArea sessions panel')
