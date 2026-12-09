#!/usr/bin/env python3
"""Overview screen rework (Part 1 §3.1):
- hero becomes the greeting block: h1 «نظرة عامة» + subtitle date · teacher · students
- the 3-stat grid becomes the 4-cell stat strip (students, attendance today,
  homework due, queue messages) — 2x2 on mobile via CSS, dividers per spec
- attention strip (gold-ink title, 3px gold bar) when something needs action
- section head gains the count badge and the «الجدول» link to the sessions tab
- queue block row (N رسالة في الانتظار · chevron to the queue screen)
- footer «لوحة النخبة · آخر تحديث …»
Day timeline and the session cards stay as they are (they work)."""
import re

P = "/home/z/my-project/frontend/src/home/HomePage.jsx"
s = open(P, encoding="utf-8").read()

# 1. destructure the extra store fields + ui
s = s.replace(
    "const { loading, students, lessonSessions, todayGroups, groupSchedule, groupMeta, allAttendance, isArabic } = ws",
    "const { loading, students, lessonSessions, todayGroups, groupSchedule, groupMeta, allAttendance, homeworkTasks, absenceStreaks, isArabic } = ws",
)

# 2. replace hero + stats with the §3.1 blocks
old = """  return (
    <div>
      {/* Hero */}
      <div className="flex flex-wrap items-end justify-between gap-3 mb-5">
        <div>
          <div className="eyebrow font-black tracking-widest text-[.66rem]" style={{ color: 'var(--brand-gold)' }}>
            {ar ? 'مسار الحصص' : 'SESSION PIPELINE'}
          </div>
          <h1 className="text-[1.55rem] sm:text-[1.8rem] font-black mt-1.5 mb-1 leading-snug">
            {ar ? 'يومك الدراسي في مسار واحد' : 'Your school day in one pipeline'}
          </h1>
          <p className="text-[.8rem] text-fg-muted m-0">
            {ar ? 'اختر اليوم، افتح الحصة، أنجز المطلوب، وأغلقها بدون التنقل بين شاشات كثيرة.' : 'Pick a day, open a session, work through it, finish — without page hopping.'}
          </p>
        </div>
        {/* CTA (guidance, not decoration): an empty center needs its first
            student before anything else makes sense. */}
        {students.length === 0 ? (
          <button className="btn-navy rounded-xl px-4 py-2.5 text-[.76rem] font-extrabold" onClick={() => ui.setArea('students')}>
            ＋ {ar ? 'أضف أول طالب' : 'Add your first student'}
          </button>
        ) : (
          <button
            className="btn-gold rounded-xl px-4 py-2.5 text-[.76rem] font-extrabold"
            onClick={() => ui.openExam({ examId: 'new' })}
            data-tour="new-standalone-exam"
          >
            <Icon name="pencil" size={15} style={{ marginInlineEnd: 6, verticalAlign: '-0.2em' }} />{ar ? 'إنشاء امتحان منفصل' : 'New standalone exam'}
          </button>
        )}
      </div>

      {/* Day timeline (restored) */}
      <DayTimeline value={selectedDay} onChange={setSelectedDay} isArabic={ar} />

      {/* Exactly 3 stats */}
      <div className="grid grid-cols-3 gap-3 mb-6 mt-4" data-tour="stats">
        <div className="nk-stat">
          <small>{dayIsToday ? (ar ? 'حصص اليوم' : "Today's sessions") : (ar ? 'حصص اليوم المحدد' : 'Selected-day sessions')}</small>
          <strong>{stats.sessionsToday}</strong>
        </div>
        <div className="nk-stat">
          <small>{dayIsToday ? (ar ? 'طلاب اليوم' : 'Students today') : (ar ? 'طلاب اليوم المحدد' : 'Students that day')}</small>
          <strong>{stats.studentsToday}</strong>
        </div>
        {dayIsToday && stats.pending > 0 && pendingSession ? (
          // CTA: pending actions jump straight to the session that needs them.
          <button className="nk-stat nk-stat--gold text-start cursor-pointer" onClick={() => ui.openSession({ groupId: pendingSession.groupName })}>
            <small>{ar ? 'إجراءات معلقة — متابعة ←' : 'Pending — resume →'}</small>
            <strong>{stats.pending}</strong>
          </button>
        ) : (
          <div className="nk-stat nk-stat--gold">
            <small>{ar ? 'إجراءات معلقة' : 'Pending actions'}</small>
            <strong>{stats.pending}</strong>
          </div>
        )}
      </div>"""
new = """  // ── Part 1 §3.1 derived numbers (all from data the store already holds) ──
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
              : [EN_DATE.format(new Date()), profile?.full_name || ''].filter(Boolean).join(' · ')}
          </p>
        </div>
        {students.length === 0 && (
          <button className="nka-btn nka-primary" onClick={() => ui.setArea('students')}>
            ＋ {ar ? 'أضف أول طالب' : 'Add your first student'}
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
        <button className="nka-statcell" style={{ cursor: 'pointer' }} onClick={() => ui.setArea('queue')}>
          <div className="nka-v nk-num">{queuePending}</div>
          <div className="nka-l">{ar ? 'رسالة في الطابور' : 'Queued messages'}</div>
        </div>
      </div>"""
assert old in s, "hero+stats anchor not found"
s = s.replace(old, new)

# 3. section head: count badge + الجدول link
old_head = """      {/* Selected day's sessions */}
      <div className="flex flex-wrap items-center justify-between gap-x-2 gap-y-0.5 mb-3" data-tour="today-sessions">
        <h2 className="text-[.98rem] font-extrabold m-0">{heading}</h2>
        <span className="text-[.68rem] text-fg-muted">{ar ? 'اضغط على الحصة لفتح مساحة العمل' : 'Tap a session to open its workspace'}</span>
      </div>"""
new_head = """      {/* Selected day's sessions — §3.1.4 section head with count + الجدول */}
      <div className="nka-secthead" style={{ marginTop: 22 }} data-tour="today-sessions">
        <h3 style={{ fontSize: '.98rem' }}>{heading}</h3>
        <span className="nka-countbadge">{sessions.length}</span>
        <button className="nka-morelink" style={{ minHeight: 36 }} onClick={() => ui.setArea('sessionsList')}>{ar ? 'الجدول' : 'Schedule'}</button>
      </div>"""
assert old_head in s, "section head anchor not found"
s = s.replace(old_head, new_head)

# 4. imports: AR_DATE_SHORT + AdminIcon not needed; add the short date formatter
s = s.replace(
    "const AR_DATE = new Intl.DateTimeFormat('ar-EG', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' })",
    "const AR_DATE = new Intl.DateTimeFormat('ar-EG', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' })",
)
s = s.replace(
    "import useContextMenu from '../hooks/useContextMenu'",
    "import useContextMenu from '../hooks/useContextMenu'\nconst AR_DATE_SHORT = new Intl.DateTimeFormat('ar-EG', { weekday: 'long', day: 'numeric', month: 'long' })",
)

# 5. queue block + footer before the closing of the main sections: insert after the sessions map block.
#    Anchor: the pending section heading (existing block after sessions) — add the queue row + footer at the very end before </div> of the component.
old_pending = """      {dayIsToday && sessions.some((s) => s.status === 'in_progress' && s.counts.unrecorded > 0) && ("""
assert old_pending in s
queue_block = """      {/* §3.1.6 Queue block — mobile row, desktop keeps its aside duty */}
      {queuePending > 0 && (
        <button className="nka-row" style={{ width: '100%', textAlign: 'start', background: 'var(--nka-card, #fff)', border: '1px solid var(--nka-line, var(--brand-line))', borderRadius: 14, padding: '13px 16px', margin: '14px 0 0', display: 'flex', alignItems: 'center', gap: 12 }} onClick={() => ui.setArea('queue')}>
          <div className="nka-row-main">
            <p className="nka-row-title">{queuePending} رسالة في الانتظار</p>
            <p className="nka-row-meta">بيتبعت كل 20 ثانية — من طابور الرسائل</p>
          </div>
          <span className="nka-tag nka-ok">شغال</span>
          <span style={{ color: 'var(--nka-faint)' }}>‹</span>
        </button>
      )}

"""
s = s.replace(old_pending, queue_block + old_pending)

# 6. footer at the end of the component: find the last closing of the exams/tasks section — append before the final `</div>\n  )\n}` of the return.
m = re.search(r"\n  \)\n\}\n", s)
# insert footer right before the last `</div>` of the return
idx = s.rfind("    </div>\n  )\n}")
assert idx > 0, "return close not found"
footer = """      <p className="nka-footer" style={{ fontSize: 10.5, color: 'var(--brand-fg-muted, #8A94A8)', marginTop: 26, textAlign: 'center' }}>
        لوحة النخبة · آخر تحديث <span className="nk-num">{new Date().toLocaleTimeString('ar-EG-u-nu-latn', { hour: '2-digit', minute: '2-digit' })}</span>
      </p>
"""
s = s[:idx] + footer + s[idx:]

open(P, "w", encoding="utf-8").write(s)
print("HomePage reworked — chars:", len(s))
