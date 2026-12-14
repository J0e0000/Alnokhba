import Icon, { hasIcon } from '../components/icons'
import { useMemo, useState } from 'react'
import { useWorkspace } from '../store/WorkspaceStore'
import { useUI } from '../shell/UIContext'
import { useLanguage } from '../context/LanguageContext'
import { SkeletonList } from '../components/Skeleton'
import { studentInGroup } from '../lib/helpers'
import { sessionDisplayState } from '../lib/sessionWindow'
import { formatLessonTime, gradeLabel } from '../lib/helpers'
import DayTimeline from '../components/DayTimeline'
import useContextMenu from '../hooks/useContextMenu'
import { useAuth } from '../context/AuthContext'
const AR_DATE_SHORT = new Intl.DateTimeFormat('ar-EG-u-nu-latn', { weekday: 'long', day: 'numeric', month: 'long' })
const EN_DATE_SHORT = new Intl.DateTimeFormat('en-GB', { weekday: 'long', day: 'numeric', month: 'long' })

const AR_TIME = (t) => {
  if (!t) return ''
  const [h, m] = String(t).split(':').map(Number)
  if (Number.isNaN(h)) return String(t)
  const period = h < 12 ? 'ص' : 'م'
  const h12 = h % 12 === 0 ? 12 : h % 12
  return `${h12}:${String(m || 0).padStart(2, '0')} ${period}`
}

const AR_WD_FULL = ['الأحد', 'الاثنين', 'الثلاثاء', 'الأربعاء', 'الخميس', 'الجمعة', 'السبت']
const EN_WD_FULL = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday']

// ═══════════════════════════════════════════════════════════════════════════
// HOME / OVERVIEW — the launchpad of the daily workflow.
//   • DAY TIMELINE (restored, owner request): the strip drives which day's
//     sessions are shown. Zero refetches — everything comes from the store.
//   • Today → open-or-reuse session flow (server-authoritative).
//   • Other days → saved sessions open as review (openLessonForGroup with a
//     date never creates sessions; completed lessons are read-only).
//   • CTA guidance (owner request): small inline buttons where a next step
//     exists — no overlays, nothing covers the working area.
// ═══════════════════════════════════════════════════════════════════════════
export default function HomePage() {
  const ws = useWorkspace()
  const { loading, students, lessonSessions, todayGroups, groupSchedule, groupMeta, allAttendance, absenceStreaks, isArabic } = ws
  const ui = useUI()
  const { profile } = useAuth()
  const { isArabic: ar } = useLanguage()
  void isArabic

  const today = (() => { const d = new Date(); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}` })()
  const [selectedDay, setSelectedDay] = useState(today)
  const dayIsToday = selectedDay === today

  const selectedWeekday = new Date(`${selectedDay}T00:00:00`).getDay()

  // Accurate counts for ANY day's lesson from the cached attendance rows
  // (allAttendance is realtime-fed) — no refetch, works for past days too.
  const countsForSession = useMemo(() => {
    const byGroup = new Map()
    students.forEach((s) => {
      if (!byGroup.has(s.group_name)) byGroup.set(s.group_name, [])
      byGroup.get(s.group_name).push(s)
    })
    return (lesson, groupName) => {
      const list = byGroup.get(groupName) || []
      const byStudent = {}
      if (lesson) {
        allAttendance.forEach((r) => {
          if (r.lesson_session_id === lesson.id && !byStudent[r.student_id]) byStudent[r.student_id] = r
        })
      }
      let present = 0, absent = 0, unrecorded = 0, hwDone = 0, hwApplicable = 0
      list.forEach((s) => {
        const att = byStudent[s.id]?.status || 'لم يرصد'
        const hw = byStudent[s.id]?.homework_status || 'لم يرصد'
        if (att === 'حاضر') present++
        else if (att === 'غائب') absent++
        else unrecorded++
        if (att !== 'غائب') {
          hwApplicable++
          if (hw === 'مكتمل' || hw === 'تم') hwDone++
        }
      })
      return { present, absent, unrecorded, total: list.length, hwDone, hwApplicable }
    }
  }, [students, allAttendance])

  const sessions = useMemo(() => {
    const names = new Set()
    // Task 65 (معادين): الحصة تنتمي لليوم المحدد بمعادها الأساسي أو بأحد
    // المواعيد الإضافية — نفس الدرس بيتلقى في أكثر من موعد.
    const coversDay = (l) => l.session_date === selectedDay
      || (Array.isArray(l.extra_dates) && l.extra_dates.includes(selectedDay))
    // Task 66 (مجموعة بمعادين): مجموعة قد يكون لها أكثر من موعد أسبوعي —
    // تظهر في كل أيام مواعيدها (group_schedule) وكذلك في يوم group_meta.day.
    ;(groupSchedule || []).forEach((r) => { if (Number(r.weekday) === selectedWeekday) names.add(r.group_name) })
    Object.entries(groupMeta || {}).forEach(([g, m]) => {
      if (m && m.day !== undefined && m.day !== '' && Number(m.day) === selectedWeekday) names.add(g)
    })
    // Groups with a lesson on that date but no schedule entry still show.
    lessonSessions.forEach((l) => { if (coversDay(l)) names.add(l.group_name) })
    return [...names].map((groupName) => {
      const lesson = lessonSessions.find((l) => l.group_name === groupName && coversDay(l))
      // وقت الموعد = سلوك اليوم المحدد من الجدول الكامل، وإلا موعد اليوم الحالي، وإلا الميتا
      const scheduled = (groupSchedule || []).find((g) => g.group_name === groupName && Number(g.weekday) === selectedWeekday)
        || todayGroups.find((g) => g.group_name === groupName)
      const meta = groupMeta?.[groupName] || {}
      const groupStudents = students.filter((s) => studentInGroup(s, groupName))
      const counts = lesson ? countsForSession(lesson, groupName) : { present: 0, absent: 0, unrecorded: groupStudents.length, total: groupStudents.length, hwDone: 0, hwApplicable: 0 }
      let status = 'not_started'
      if (lesson?.status === 'open') status = 'in_progress'
      else if (lesson?.status === 'completed') status = 'completed'
      // OWNER RULE (live-review A1): the DISPLAY state comes from the
      // scheduled window — «جارية الآن» only inside it, «قادمة» before it,
      // «انتهت» after it. The DB `status` keeps driving sorting, the CTA and
      // the pending stats; this `displayState` drives only what the teacher
      // reads on the card.
      const displayState = sessionDisplayState({
        lesson,
        sessionDate: selectedDay,
        groupName,
        scheduledTime: scheduled?.lesson_time || meta.time || null,
        now: new Date(),
      })
      const time = scheduled?.lesson_time || meta.time || lesson?.started_at?.slice(11, 16)
      const marked = counts.present + counts.absent
      return {
        groupName,
        stage: meta.stage || lesson?.stage || groupStudents[0]?.stage || '',
        time,
        studentCount: groupStudents.length,
        status,
        displayState,
        counts,
        marked,
        lessonId: lesson?.id || null,
        lesson,
      }
    }).sort((a, b) => {
      const order = { in_progress: 0, not_started: 1, completed: 2 }
      if (order[a.status] !== order[b.status]) return order[a.status] - order[b.status]
      return String(a.time || '').localeCompare(String(b.time || ''))
    })
  }, [todayGroups, groupSchedule, lessonSessions, groupMeta, students, countsForSession, selectedDay, selectedWeekday])

  const stats = useMemo(() => {
    const sessionsToday = sessions.length
    const studentsToday = sessions.reduce((sum, s) => sum + s.studentCount, 0)
    let pending = 0
    sessions.forEach((s) => {
      if (s.status === 'in_progress') pending += s.counts.unrecorded
      else if (s.status === 'not_started') pending += s.studentCount
    })
    return { sessionsToday, studentsToday, pending }
  }, [sessions])

  // الامتحانات المنفصلة — أحدث 4 امتحانات كبطاقات بنفس شكل حصص اليوم
  const standaloneExams = ws.standaloneExams || []
  // الواجبات التفاعلية (056) — أحدث 3 واجبات مع عدّاد الحل
  const homeworkTasks = ws.homeworkTasks || []
  const hwCards = useMemo(() => homeworkTasks.slice(0, 3).map((task) => {
    const pool = task.group_name ? (ws.students || []).filter((s) => studentInGroup(s, task.group_name)) : (ws.students || [])
    const solved = (ws.homeworkSubmissions || []).filter((x) => x.task_id === task.id).length
    return { task, solved, pool: pool.length }
  }), [homeworkTasks, ws.students, ws.homeworkSubmissions])
  // الامتحانات الأونلاين (057) — أحدث 3 امتحانات مع عدّاد المحاولات
  const onlineExams = ws.onlineExams || []
  const oeCards = useMemo(() => onlineExams.slice(0, 3).map((exam) => {
    const pool = exam.group_name ? (ws.students || []).filter((s) => studentInGroup(s, exam.group_name)) : (ws.students || [])
    const attempts = (ws.onlineExamAttempts || []).filter((x) => x.exam_id === exam.id)
    const finished = attempts.filter((a) => a.status === 'submitted' || a.status === 'expired').length
    return { exam, finished, started: attempts.length, pool: pool.length }
  }), [onlineExams, ws.students, ws.onlineExamAttempts])
  const standaloneScores = ws.standaloneExamScores || []
  const examCards = useMemo(() => standaloneExams.slice(0, 4).map((exam) => {
    const graded = standaloneScores.filter((r) => r.exam_id === exam.id).length
    const pool = exam.group_name ? students.filter((s) => studentInGroup(s, exam.group_name)).length : students.length
    return { exam, graded, pool }
  }), [standaloneExams, standaloneScores, students])

  // Pill text follows the SCHEDULED-window display state (owner rule A1),
  // not the raw DB status: a pre-opened 06:00 card reads «قادمة», not
  // «جارية الآن». Colors mirror the same three visual states as before.
  const statusPill = (displayState) => {
    if (displayState === 'live') return <span className="nk-pill nk-pill-live">● {ar ? 'جارية الآن' : 'In progress'}</span>
    if (displayState === 'ended') return <span className="nk-pill nk-pill-done">✓ {ar ? 'انتهت' : 'Ended'}</span>
    if (displayState === 'completed') return <span className="nk-pill nk-pill-done">✓ {ar ? 'منتهية' : 'Completed'}</span>
    if (displayState === 'upcoming') return <span className="nk-pill nk-pill-pending">○ {ar ? 'قادمة' : 'Upcoming'}</span>
    return <span className="nk-pill nk-pill-pending">○ {ar ? 'لم تبدأ' : 'Not started'}</span>
  }

  // THE NEXT SESSION — the one the teacher is most likely supposed to open.
  // Sessions are already sorted in_progress → not_started → completed (time
  // within each group), so the first non-completed session IS the next one.
  // It gets a distinct visual treatment (gold card + badge), never just an
  // icon — the hierarchy must be recognizable at a glance.
  const nextKey = sessions.length && sessions[0].status !== 'completed' ? sessions[0].groupName : null

  // OWNER RULE (أي حصة في أي وقت): today keeps open-or-reuse; any other day
  // opens that day's session normally — saved ones re-open, missing ones are
  // CREATED for that date (forgot to log yesterday / preparing ahead). The
  // workspace shows a gentle «مش حصة النهارده» notice either way.
  const openDaySession = (s) => {
    if (dayIsToday) ui.openSession({ groupId: s.groupName })
    else ui.openSession({ groupId: s.groupName, date: selectedDay })
  }

  // CTA targets (inline, non-covering): the first session that actually needs
  // the teacher right now — used by the pending-actions stat and the notice.
  const pendingSession = sessions.find((s) => s.status === 'in_progress' && s.counts.unrecorded > 0)

  // Task 65 — right-click / long-press على بطاقة الحصة: فتح + نسخ الموضوع.
  const { triggerProps, contextMenu } = useContextMenu()
  const sessionMenuItems = (s) => {
    const items = [{
      icon: '▶',
      label: ar ? (s.displayState === 'live' ? 'متابعة الحصة' : 'فتح الحصة') : 'Open session',
      onClick: () => openDaySession(s),
    }]
    if (s.lesson?.lesson_topic) {
      items.push({
        icon: '⧉',
        label: ar ? 'نسخ موضوع الحصة' : 'Copy lesson topic',
        onClick: async () => {
          try { await navigator.clipboard.writeText(s.lesson.lesson_topic); ws.showToast?.(ar ? 'تم نسخ الموضوع ✓' : 'Topic copied', 'success') }
          catch { ws.showToast?.(ar ? 'تعذر النسخ' : 'Copy failed', 'error') }
        },
      })
    }
    return items
  }

  if (loading) {
    return (
      <div className="pt-2">
        <div className="nk-skeleton h-24 w-full mb-5" />
        <div className="grid grid-cols-3 gap-3 mb-6">
          <div className="nk-skeleton h-24" /><div className="nk-skeleton h-24" /><div className="nk-skeleton h-24" />
        </div>
        <SkeletonList rows={3} />
      </div>
    )
  }

  const heading = dayIsToday ? (ar ? 'حصص اليوم' : "Today's sessions") : (ar ? `حصص يوم ${AR_WD_FULL[selectedWeekday]}` : `Sessions · ${EN_WD_FULL[selectedWeekday]}`)

  // ── Part 1 §3.1 derived numbers (all from data the store already holds) ──
  const activeStudents = students.filter((st) => !st.archived)
  const todayKey2 = `${new Date().getFullYear()}-${String(new Date().getMonth() + 1).padStart(2, '0')}-${String(new Date().getDate()).padStart(2, '0')}`
  const todayAtt = allAttendance.filter((r) => r && String(r.session_date || '').slice(0, 10) === todayKey2)
  const attRecorded = todayAtt.filter((r) => r.status === 'حاضر' || r.status === 'غائب' || r.status === 'متأخر').length
  const attPresent = todayAtt.filter((r) => r.status === 'حاضر' || r.status === 'متأخر').length
  const attPct = attRecorded > 0 ? Math.round((attPresent / attRecorded) * 100) : null
  const hwOpen = (homeworkTasks || []).filter((t) => t && !t.archived !== false && String(t.status || '') !== 'published' ? false : false).length
  const hwDue = (homeworkTasks || []).filter((t) => t && t.due_date && String(t.due_date) >= todayKey2).length
  const hwLate = (homeworkTasks || []).filter((t) => t && t.due_date && String(t.due_date) < todayKey2).length
  const queuePending = (ui.queue?.items || []).filter((_, i) => { const st = ui.queue?.status?.[i]; return !st || st === 'pending' }).length
  const streakedCount = Object.values(absenceStreaks || {}).filter((v) => Number(v?.streak || v) >= 2).length
  const needsAttention = dayIsToday && (stats.pending > 0 || streakedCount > 0)
  const attentionBody = [
    streakedCount > 0 ? `${streakedCount} طلاب غايبين حصتين ورا بعض` : null,
    hwLate > 0 ? `${hwLate} واجب متأخر` : null,
    stats.pending > 0 ? `${stats.pending} إجراء معلق في الحصص` : null,
  ].filter(Boolean).join('، ')

  return (
    <div>
      {/* §3.1.1 Greeting block */}
      <div className="flex flex-wrap items-end justify-between gap-3 mb-4">
        <div style={{ minWidth: 0 }}>
          <h1 className="text-[1.45rem] sm:text-[1.7rem] font-black m-0 leading-snug" style={{ letterSpacing: '-.2px' }}>
            {ar ? 'نظرة عامة' : 'Overview'}
          </h1>
          <p className="text-[.78rem] text-fg-muted m-0 mt-0.5">
            {ar
              ? [AR_DATE_SHORT.format(new Date()), profile?.full_name || '', `${activeStudents.length} طالب في ${(ws.groups || []).length || 1} مجموعات`].filter(Boolean).join(' · ')
              : [EN_DATE_SHORT.format(new Date()), profile?.full_name || ''].filter(Boolean).join(' · ')}
          </p>
        </div>
        {students.length === 0 && (
          <button className="nka-btn nka-primary" onClick={() => ui.setArea('students')}>
            + {ar ? 'أضف أول طالب' : 'Add your first student'}
          </button>
        )}
      </div>

      {/* §3.1.2 Attention strip — only when something needs action */}
      {needsAttention && (
        <div className="nka-notice" style={{ margin: '0 0 4px' }} role="status">
          <span className="nka-bar" />
          <span style={{ minWidth: 0 }}>
            <b className="nka-ntitle" style={{ display: 'block' }}>{ar ? 'محتاج انتباهك' : 'Needs your attention'}</b>
            <span className="nka-nbody" style={{ display: 'block' }}>{attentionBody}.</span>
          </span>
        </div>
      )}

      {/* Day timeline (restored) */}
      <DayTimeline value={selectedDay} onChange={setSelectedDay} isArabic={ar} />

      {/* §3.1.3 Stat strip — four cells, 2x2 on mobile, 1px dividers */}
      <div className="nka-statstrip" style={{ display: 'grid', gridTemplateColumns: 'repeat(2, 1fr)', gap: 0 }} data-tour="stats">
        <div className="nka-statcell" style={{ borderInlineStart: 0, borderBottom: '1px solid var(--nka-line-soft, var(--brand-line))' }}>
          <div className="nka-v nk-num">{activeStudents.length}</div>
          <div className="nka-l">{ar ? 'طالب نشط' : 'Active students'}</div>
        </div>
        <div className="nka-statcell" style={{ borderBottom: '1px solid var(--nka-line-soft, var(--brand-line))' }}>
          <div className="nka-v nk-num">{attPct != null ? `${attPct}%` : '—'}</div>
          <div className="nka-l">{attPct != null ? `${ar ? 'حضور النهاردة · ' : 'Today · '}${attPresent} ${ar ? 'من' : 'of'} ${attRecorded}` : (ar ? 'حضور النهاردة' : 'Today')}</div>
        </div>
        <div className="nka-statcell" style={{ borderInlineStart: 0 }}>
          <div className="nka-v nk-num">{hwDue}</div>
          <div className="nka-l">{ar ? 'واجبات مستحقة' : 'Homework due'}{hwLate > 0 && <span className="nka-extra nka-danger"> · {hwLate} {ar ? 'متأخرة' : 'late'}</span>}</div>
        </div>
        <button className="nka-statcell" style={{ cursor: 'pointer' }} onClick={() => ui.setArea('reports')}>
          <div className="nka-v nk-num">{queuePending}</div>
          <div className="nka-l">{ar ? 'رسالة في الطابور' : 'Queued messages'}</div>
        </button>
      </div>

      {/* Selected day's sessions — §3.1.4 section head with count + الجدول */}
      <div className="nka-secthead" style={{ marginTop: 22 }} data-tour="today-sessions">
        <h3 style={{ fontSize: '.98rem' }}>{heading}</h3>
        <span className="nka-countbadge">{sessions.length}</span>
        <button className="nka-morelink" style={{ minHeight: 36 }} onClick={() => ui.setArea('settings')}>{ar ? 'الجدول' : 'Schedule'}</button>
      </div>

      {sessions.length === 0 ? (
        <div className="nk-content text-center py-10">
          <div className="mb-2" aria-hidden="true"><Icon name="layout-dashboard" size={30} /></div>
          <p className="font-extrabold mb-1">
            {dayIsToday ? (ar ? 'لا توجد حصص مجدولة اليوم' : 'No sessions scheduled today') : (ar ? 'لا توجد حصص في هذا اليوم' : 'No sessions on this day')}
          </p>
          <p className="text-[.78rem] text-fg-muted m-0">
            {dayIsToday
              ? (ar ? 'أضف مواعيد المجموعات من جدول الأسبوع.' : 'Add group schedules from the weekly schedule.')
              : (ar ? 'اختر يومًا آخر من الشريط الزمني بالأعلى.' : 'Pick another day from the timeline above.')}
          </p>
          {/* CTA: the one action that fixes an empty today. */}
          {dayIsToday && (
            <button className="btn-navy rounded-xl px-4 py-2.5 text-[.76rem] font-extrabold mt-3" onClick={() => ui.setArea('settings')}>
              ＋ {ar ? 'إضافة مواعيد المجموعات' : 'Add group schedules'}
            </button>
          )}
        </div>
      ) : (
        <div className="grid gap-2.5">
          {sessions.map((s) => {
            const isNext = dayIsToday && s.groupName === nextKey
            const noLessonPast = !dayIsToday && !s.lessonId
            // OWNER RULE (أي حصة في أي وقت): كل بطاقات الأيام قابلة للفتح —
            // اليوم الموجود بيه حصة بيفتحها، واليوم اللي مفيش بيه بيفتح حصة
            // جديدة بتاريخه (الوورك سبيس بيعرض تنبيه بسيط إن التاريخ مش النهارده).
            return (
              <button
                key={s.groupName}
                className={`nk-session-card nk-ctx-target ${isNext ? 'nk-session-card--next' : ''}`}
                onClick={() => openDaySession(s)}
                aria-label={`${ar ? 'فتح' : 'Open'} ${s.groupName}`}
                {...triggerProps(() => sessionMenuItems(s), s.groupName)}
              >
                <span className="flex items-center gap-3 min-w-0">
                  <span className="nk-session-icon" aria-hidden="true">⌂</span>
                  <span className="min-w-0">
                    {isNext && (
                      <span className="nk-next-badge mb-1.5">
                        {s.displayState === 'live'
                          ? (ar ? '▶ أكمل هذه الحصة الآن' : '▶ Continue this session now')
                          : (ar ? 'الحصة القادمة' : 'Next session')}
                      </span>
                    )}
                    <b className="block text-[.88rem] truncate">{s.groupName}</b>
                    <small className="block text-[.7rem] text-fg-muted mt-1 truncate">
                      {s.stage ? `${gradeLabel(s.stage, ar)} · ` : ''}{s.time ? <span dir="ltr" style={{ unicodeBidi: 'isolate' }}>{formatLessonTime(s.time, ar)}</span> : ''}{s.studentCount ? ` · ${s.studentCount} ${ar ? 'طالب' : 'students'}` : ''}
                    </small>
                    {(s.status === 'in_progress' || (s.lessonId && !dayIsToday)) && (
                      <span className="flex items-center gap-2 mt-1.5">
                        <span className="nk-bar nk-bar--ok w-24"><span style={{ width: `${s.studentCount ? Math.round((s.marked / s.studentCount) * 100) : 0}%` }} /></span>
                        <span className="text-[.64rem] text-fg-muted"><span dir="ltr" style={{ unicodeBidi: 'isolate' }}>{s.marked}/{s.studentCount}</span> {ar ? 'تم تسجيل حضورهم' : 'recorded'}</span>
                      </span>
                    )}
                  </span>
                </span>
                <span className="flex flex-col items-end gap-1.5 shrink-0">
                  {(s.lesson?.extra_dates || []).length > 0 && (
                    <span className="nk-pill nk-pill-pending" title={ar ? 'الحصة ليها معاد إضافي — تظهر في كل المواعيد' : 'This session has an extra date'}>
                      <Icon name="calendar" size={15} style={{ marginInlineEnd: 6, verticalAlign: '-0.2em' }} />{ar ? 'مواعيد' : 'Dates'}: {s.lesson.extra_dates.length + 1}
                    </span>
                  )}
                  {statusPill(s.displayState)}
                  <span className="text-[.66rem] font-extrabold" style={{ color: 'var(--brand-gold)' }}>
                    {noLessonPast
                      ? (ar ? 'فتح حصة لهذا اليوم ←' : 'Open for this day →')
                      : s.displayState === 'completed'
                        ? (ar ? (dayIsToday ? 'عرض ←' : 'مراجعة ←') : (dayIsToday ? 'View →' : 'Review →'))
                        : s.displayState === 'live'
                          ? (ar ? 'متابعة ←' : 'Resume →')
                          : (ar ? 'فتح الحصة ←' : 'Open →')}
                  </span>
                </span>
              </button>
            )
          })}
        </div>
      )}

      {/* Attention (automation, rule 18) + its one-click CTA */}
      {/* §3.1.6 Queue block — mobile row, desktop keeps its aside duty */}
      {queuePending > 0 && (
        <button className="nka-row" style={{ width: '100%', textAlign: 'start', background: 'var(--nka-card, #fff)', border: '1px solid var(--nka-line, var(--brand-line))', borderRadius: 14, padding: '13px 16px', margin: '14px 0 0', display: 'flex', alignItems: 'center', gap: 12 }} onClick={() => ui.setArea('reports')}>
          <div className="nka-row-main">
            <p className="nka-row-title">{queuePending} رسالة في الانتظار</p>
            <p className="nka-row-meta">بيتبعت كل 20 ثانية — من طابور الرسائل</p>
          </div>
          <span className="nka-tag nka-ok">شغال</span>
          <span style={{ color: 'var(--nka-faint)' }}>‹</span>
        </button>
      )}

      {dayIsToday && sessions.some((s) => s.status === 'in_progress' && s.counts.unrecorded > 0) && (
        <div className="nk-notice mt-5 flex flex-wrap items-center justify-between gap-3">
          <span>{ar ? 'حصص جارية لديها طلاب لم يُرصد حضورهم بعد — أكمل الرصد قبل الإنهاء.' : 'Running sessions still have unrecorded students — finish marking before finalizing.'}</span>
          {pendingSession && (
            <button className="btn-gold rounded-xl px-3.5 py-2 text-[.72rem] font-extrabold shrink-0" onClick={() => ui.openSession({ groupId: pendingSession.groupName })}>
              {ar ? 'إكمال الرصد ←' : 'Finish marking →'}
            </button>
          )}
        </div>
      )}

      {/* Task 65 — قائمة السياق (right-click / long-press) لبطاقات الحصص */}
      {contextMenu}

      {/* ══ الامتحانات المنفصلة — نفس شكل بطاقات الحصص ══ */}
      {students.length > 0 && (
        <div className="mt-7">
          <div className="flex flex-wrap items-center justify-between gap-x-2 gap-y-0.5 mb-3">
            <h2 className="text-[.98rem] font-extrabold m-0">{ar ? 'الامتحانات المنفصلة' : 'Standalone exams'}</h2>
            <button className="text-[.7rem] font-extrabold cursor-pointer bg-transparent border-0 p-0" style={{ color: 'var(--brand-gold)' }} onClick={() => ui.openExam({ examId: 'new' })}>
              + {ar ? 'امتحان جديد' : 'New exam'}
            </button>
          </div>
          {examCards.length === 0 ? (
            <p className="text-[.74rem] text-fg-muted m-0">
              {ar ? 'لا يوجد امتحانات منفصلة بعد — امتحان مستقل عن الحصص: اللي امتحن هو اللي حضر، وسلم تقديرات بتتحكم فيه بالكامل.' : 'No standalone exams yet — independent from sessions: whoever took it is present, with a fully customizable grade scale.'}
            </p>
          ) : (
            <div className="grid gap-2.5">
              {examCards.map(({ exam, graded, pool }) => (
                <button
                  key={exam.id}
                  className="nk-session-card"
                  onClick={() => ui.openExam({ examId: exam.id })}
                  aria-label={`${ar ? 'فتح الامتحان' : 'Open exam'} ${exam.title}`}
                >
                  <span className="flex items-center gap-3 min-w-0">
                    <span className="nk-session-icon" aria-hidden="true"><Icon name="pencil" size={16} /></span>
                    <span className="min-w-0">
                      <b className="block text-[.88rem] truncate">{exam.title}</b>
                      <small className="block text-[.7rem] text-fg-muted mt-1 truncate">
                        {exam.exam_date}{exam.group_name ? ` · ${exam.group_name}` : ''} · {ar ? 'النهائي' : 'Max'}: {exam.max_score}
                      </small>
                      <span className="flex items-center gap-2 mt-1.5">
                        <span className="nk-bar nk-bar--ok w-24"><span style={{ width: `${pool ? Math.round((graded / pool) * 100) : 0}%` }} /></span>
                        <span className="text-[.64rem] text-fg-muted">{graded}/{pool} {ar ? 'رصدوا' : 'graded'}</span>
                      </span>
                    </span>
                  </span>
                  <span className="flex flex-col items-end gap-1.5 shrink-0">
                    <span className={`nk-pill ${exam.status === 'open' ? 'nk-pill-live' : 'nk-pill-done'}`}>
                      {exam.status === 'open' ? (ar ? '● جاري الرصد' : '● Grading') : (ar ? '✓ منتهي' : '✓ Done')}
                    </span>
                    <span className="text-[.66rem] font-extrabold" style={{ color: 'var(--brand-gold)' }}>
                      {exam.status === 'open' ? (ar ? 'متابعة الرصد ←' : 'Grade →') : (ar ? 'عرض ←' : 'View →')}
                    </span>
                  </span>
                </button>
              ))}
            </div>
          )}
        </div>
      )}

      {/* ══ الواجبات التفاعلية — اختيار الإجابة من البوابة (056) ══ */}
      {students.length > 0 && (
        <div className="mt-7">
          <div className="flex flex-wrap items-center justify-between gap-x-2 gap-y-0.5 mb-3">
            <h2 className="text-[.98rem] font-extrabold m-0">{ar ? 'الواجبات التفاعلية' : 'Interactive homework'}</h2>
            <button className="text-[.7rem] font-extrabold cursor-pointer bg-transparent border-0 p-0" style={{ color: 'var(--brand-gold)' }} onClick={() => ui.openTask({ taskId: 'new' })}>
              ＋ {ar ? 'إنشاء واجب' : 'New homework'}
            </button>
          </div>
          {hwCards.length === 0 ? (
            <p className="text-[.74rem] text-fg-muted m-0">
              {ar ? 'لا يوجد واجبات تفاعلية بعد — واجب بأسئلة اختيار إجابة يحله الطالب من بوابة QR والتصحيح تلقائي على السيرفر.' : 'No interactive homework yet — MCQ homework solved from the QR portal with server-side auto-grading.'}
            </p>
          ) : (
            <div className="grid gap-2.5">
              {hwCards.map(({ task, solved, pool }) => (
                <button
                  key={task.id}
                  className="nk-session-card"
                  onClick={() => ui.openTask({ taskId: task.id })}
                  aria-label={`${ar ? 'فتح الواجب' : 'Open homework'} ${task.title}`}
                >
                  <span className="flex items-center gap-3 min-w-0">
                    <span className="nk-session-icon" aria-hidden="true"><Icon name="pencil" size={16} /></span>
                    <span className="min-w-0">
                      <b className="block text-[.88rem] truncate">{task.title}</b>
                      <small className="block text-[.7rem] text-fg-muted mt-1 truncate">
                        {task.group_name || (ar ? 'كل الطلاب' : 'All students')}{task.due_date ? ` · ${ar ? 'آخر موعد' : 'Due'}: ${task.due_date}` : ''} · {ar ? 'الإجمالي' : 'Total'}: {task.max_score}
                      </small>
                      <span className="flex items-center gap-2 mt-1.5">
                        <span className="nk-bar nk-bar--ok w-24"><span style={{ width: `${pool ? Math.round((solved / pool) * 100) : 0}%` }} /></span>
                        <span className="text-[.64rem] text-fg-muted">{solved}/{pool} {ar ? 'سلّموا' : 'solved'}</span>
                      </span>
                    </span>
                  </span>
                  <span className="flex flex-col items-end gap-1.5 shrink-0">
                    <span className={`nk-pill ${task.status === 'published' ? 'nk-pill-live' : 'nk-pill-done'}`}>
                      {task.status === 'published' ? (ar ? '● منشور' : '● Published') : (ar ? '✓ مغلق' : '✓ Closed')}
                    </span>
                    <span className="text-[.66rem] font-extrabold" style={{ color: 'var(--brand-gold)' }}>
                      {ar ? 'عرض النتائج ←' : 'View →'}
                    </span>
                  </span>
                </button>
              ))}
            </div>
          )}
        </div>
      )}

      {/* ══ الامتحانات الأونلاين — مؤقت سيرفر + تصحيح تلقائي (057) ══ */}
      {students.length > 0 && (
        <div className="mt-7">
          <div className="flex flex-wrap items-center justify-between gap-x-2 gap-y-0.5 mb-3">
            <h2 className="text-[.98rem] font-extrabold m-0">{ar ? 'الامتحانات الأونلاين' : 'Online exams'}</h2>
            <button className="text-[.7rem] font-extrabold cursor-pointer bg-transparent border-0 p-0" style={{ color: 'var(--brand-gold)' }} onClick={() => ui.openOnlineExam({ examId: 'new' })}>
              + {ar ? 'امتحان جديد' : 'New exam'}
            </button>
          </div>
          {oeCards.length === 0 ? (
            <p className="text-[.74rem] text-fg-muted m-0">
              {ar ? 'لا يوجد امتحانات أونلاين بعد — امتحان MCQ بمؤقت حقيقي يحسبه السيرفر، الطالب يحله من بوابة QR والتصحيح تلقائي.' : 'No online exams yet — timed MCQ exams with a server-computed timer, solved from the QR portal with auto-grading.'}
            </p>
          ) : (
            <div className="grid gap-2.5">
              {oeCards.map(({ exam, finished, started, pool }) => (
                <button
                  key={exam.id}
                  className="nk-session-card"
                  onClick={() => ui.openOnlineExam({ examId: exam.id })}
                  aria-label={`${ar ? 'فتح الامتحان' : 'Open exam'} ${exam.title}`}
                >
                  <span className="flex items-center gap-3 min-w-0">
                    <span className="nk-session-icon" aria-hidden="true">⏱</span>
                    <span className="min-w-0">
                      <b className="block text-[.88rem] truncate">{exam.title}</b>
                      <small className="block text-[.7rem] text-fg-muted mt-1 truncate">
                        {exam.group_name || (ar ? 'كل الطلاب' : 'All students')} · {ar ? 'المدة' : 'Duration'}: {exam.duration_minutes} {ar ? 'دقيقة' : 'min'} · {ar ? 'الإجمالي' : 'Total'}: {exam.max_score}
                      </small>
                      <span className="flex items-center gap-2 mt-1.5">
                        <span className="nk-bar nk-bar--ok w-24"><span style={{ width: `${pool ? Math.round((finished / pool) * 100) : 0}%` }} /></span>
                        <span className="text-[.64rem] text-fg-muted">{finished}/{pool} {ar ? 'سلّموا' : 'finished'}{started > finished ? ` · ${started - finished} ${ar ? 'جاري' : 'active'}` : ''}</span>
                      </span>
                    </span>
                  </span>
                  <span className="flex flex-col items-end gap-1.5 shrink-0">
                    <span className={`nk-pill ${exam.status === 'open' ? 'nk-pill-live' : 'nk-pill-done'}`}>
                      {exam.status === 'open' ? (ar ? '● مفتوح' : '● Open') : (exam.status === 'scheduled' ? (ar ? '⏱ مجدول' : '⏱ Scheduled') : (ar ? '✓ مغلق' : '✓ Closed'))}
                    </span>
                    <span className="text-[.66rem] font-extrabold" style={{ color: 'var(--brand-gold)' }}>
                      {ar ? 'المراقبة ←' : 'Monitor →'}
                    </span>
                  </span>
                </button>
              ))}
            </div>
          )}
        </div>
      )}
      <p className="nka-footer" style={{ fontSize: 10.5, color: 'var(--brand-fg-muted, #8A94A8)', marginTop: 26, textAlign: 'center' }}>
        لوحة النخبة · آخر تحديث <span className="nk-num">{new Date().toLocaleTimeString('ar-EG-u-nu-latn', { hour: '2-digit', minute: '2-digit' })}</span>
      </p>
    </div>
  )
}
