import { useMemo } from 'react'
import { useWorkspace } from '../store/WorkspaceStore'
import { useUI } from '../shell/UIContext'
import { useLanguage } from '../context/LanguageContext'
import { ACalendar } from '../admin/icons'
import { sessionDisplayState } from '../lib/sessionWindow'
import { formatLessonTime } from '../lib/helpers'
import '../admin/admin.css'

// ═══════════════════════════════════════════════════════════════════════════
// SESSIONS — «الحصص» bottom-bar tab (Part 1 §2). A light list view over the
// data the app already fetches (group_schedule + lesson_sessions in the
// workspace store): today's sessions with open buttons, then the weekly
// schedule grouped by day. No new queries, no new area state.
// ═══════════════════════════════════════════════════════════════════════════

const WEEKDAYS = ['الأحد', 'الإثنين', 'الثلاثاء', 'الأربعاء', 'الخميس', 'الجمعة', 'السبت']

const fmtTime = (t) => formatLessonTime(t, true) || ''

// أول معاد جاي لليوم الأسبوعي ده (النهارده نفسه لو اليوم مطابق) — عشان صف
// الجدول الأسبوعي يفتح حصة المجموعة بتاريخه (OWNER RULE: أي حصة في أي وقت).
const nextDateFor = (weekday) => {
  const d = new Date()
  d.setDate(d.getDate() + ((Number(weekday) - d.getDay() + 7) % 7))
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`
}

export default function SessionsListArea() {
  const ws = useWorkspace()
  const ui = useUI()
  const { isArabic } = useLanguage()

  const today = new Date()
  const todayKey = `${today.getFullYear()}-${String(today.getMonth() + 1).padStart(2, '0')}-${String(today.getDate()).padStart(2, '0')}`
  const todayWeekday = today.getDay()

  const todays = useMemo(() => {
    const names = new Set()
    ;(ws.groupSchedule || []).forEach((r) => { if (Number(r.weekday) === todayWeekday) names.add(r.group_name) })
    Object.entries(ws.settings?.group_meta || {}).forEach(([g, m]) => {
      if (m && m.day !== undefined && Number(m.day) === todayWeekday) names.add(g)
    })
    ;(ws.lessonSessions || []).forEach((l) => {
      if (l?.session_date === todayKey || (Array.isArray(l?.extra_dates) && l.extra_dates.includes(todayKey))) names.add(l.group_name)
    })
    return [...names].map((groupName) => {
      const lesson = (ws.lessonSessions || []).find((l) => l.group_name === groupName && (l.session_date === todayKey || (Array.isArray(l.extra_dates) && l.extra_dates.includes(todayKey))))
      const scheduled = (ws.groupSchedule || []).find((g) => g.group_name === groupName && Number(g.weekday) === todayWeekday)
        || (ws.todayGroups || []).find((g) => g.group_name === groupName)
      const meta = ws.settings?.group_meta?.[groupName] || {}
      const groupStudents = (ws.students || []).filter((s) => (ws.studentInGroup ? ws.studentInGroup(s, groupName) : s.group_name === groupName))
      return {
        groupName,
        time: scheduled?.lesson_time || meta.time || null,
        studentCount: groupStudents.length,
        lesson,
        displayState: sessionDisplayState({
          lesson,
          sessionDate: todayKey,
          groupName,
          scheduledTime: scheduled?.lesson_time || meta.time || null,
          now: today,
        }),
      }
    }).sort((a, b) => String(a.time || '').localeCompare(String(b.time || '')))
  }, [ws.groupSchedule, ws.lessonSessions, ws.todayGroups, ws.settings, ws.students, todayWeekday, todayKey])

  const week = useMemo(() => {
    const byDay = new Map()
    for (const r of ws.groupSchedule || []) {
      if (!r?.group_name) continue
      const d = Number(r.weekday)
      if (!Number.isInteger(d) || d < 0 || d > 6) continue
      if (!byDay.has(d)) byDay.set(d, [])
      byDay.get(d).push(r)
    }
    return [...byDay.entries()].sort((a, b) => a[0] - b[0])
  }, [ws.groupSchedule])

  const stateTag = (ds) => {
    if (ds === 'in_progress') return <span className="nka-tag nka-ok">جارٍ الآن</span>
    if (ds === 'ended') return <span className="nka-tag nka-neutral">انتهت</span>
    if (ds === 'completed') return <span className="nka-tag nka-neutral">منتهية</span>
    return <span className="nka-tag nka-soon">قادمة</span>
  }

  return (
    <div className="nka" dir={isArabic ? 'rtl' : 'ltr'}>
      <div className="nka-pagehead" style={{ marginTop: 6 }}>
        <div>
          <h1>{isArabic ? 'الحصص' : 'Sessions'}</h1>
          <div className="nka-subtitle">
            {isArabic ? `${WEEKDAYS[todayWeekday]} ${today.getDate()} ${['يناير','فبراير','مارس','أبريل','مايو','يونيو','يوليو','أغسطس','سبتمبر','أكتوبر','نوفمبر','ديسمبر'][today.getMonth()]}` : today.toDateString()}
          </div>
        </div>
      </div>

      <div className="nka-secthead">
        <h3>{isArabic ? 'حصص النهاردة' : 'Today'}</h3>
        {todays.length > 0 && <span className="nka-countbadge">{todays.length}</span>}
      </div>
      {todays.length === 0 ? (
        <p className="nka-emptyline">{isArabic ? 'مفيش حصص مجدولة النهاردة.' : 'No sessions scheduled today.'}</p>
      ) : (
        <div className="nka-list nka-fadein">
          {todays.map((s) => (
            <div className="nka-row" key={s.groupName}>
              <div className="nka-row-main">
                <p className="nka-row-title">{s.groupName}</p>
                <p className="nka-row-meta">
                  {[s.time ? fmtTime(s.time) : null, `${s.studentCount} طالب`].filter(Boolean).join(' · ')}
                </p>
              </div>
              {stateTag(s.displayState)}
              <button
                className="nka-btn nka-primary"
                onClick={() => ui.openSession?.({ groupName: s.groupName, date: todayKey })}
              >
                {s.lesson ? (isArabic ? 'متابعة' : 'Resume') : (isArabic ? 'فتح الحصة' : 'Open')}
              </button>
            </div>
          ))}
        </div>
      )}

      <div className="nka-secthead">
        <h3>{isArabic ? 'الجدول الأسبوعي' : 'Weekly schedule'}</h3>
      </div>
      {week.length === 0 ? (
        <p className="nka-emptyline">{isArabic ? 'لسه مفيش جدول أسبوعي — بيتبني من مواعيد المجموعات.' : 'No weekly schedule yet.'}</p>
      ) : (
        week.map(([day, rows]) => (
          <div key={day}>
            <div className="nka-group-label" style={{ display: 'flex', alignItems: 'center', gap: 7, margin: '18px 0 4px', fontSize: 11.5, fontWeight: 800, color: 'var(--nka-faint)' }}>
              <ACalendar size={13} />
              {WEEKDAYS[day]}
            </div>
            <div className="nka-list nka-fadein">
              {rows.map((r, i) => (
                <button
                  className="nka-row" key={`${r.group_name}-${i}`}
                  style={{ width: '100%', textAlign: 'start', cursor: 'pointer', background: 'var(--nka-card, #fff)', border: '1px solid var(--nka-line, var(--brand-line))' }}
                  title={isArabic ? 'فتح حصة المجموعة دي بأول معاد جاي لهذا اليوم — لو مش النهارده هتظهر تنبيه بسيط' : 'Open this group session at its next date'}
                  onClick={() => ui.openSession?.({ groupName: r.group_name, date: nextDateFor(day) })}
                >
                  <div className="nka-row-main">
                    <p className="nka-row-title">{r.group_name}</p>
                  </div>
                  <span className="nka-row-meta" style={{ margin: 0 }}><span className="nka-num">{fmtTime(r.lesson_time)}</span></span>
                  <span className="text-[.66rem] font-extrabold" style={{ color: 'var(--brand-gold)', whiteSpace: 'nowrap' }}>
                    {Number(day) === todayWeekday ? (isArabic ? 'فتح ←' : 'Open →') : (isArabic ? 'فتح حصة ←' : 'Open session →')}
                  </span>
                </button>
              ))}
            </div>
          </div>
        ))
      )}
    </div>
  )
}
