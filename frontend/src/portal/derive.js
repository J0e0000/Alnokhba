/**
 * Portal derived data — pure functions shared by the screens.
 * Everything reads ONLY from the portal RPC payload the app already fetches
 * (no new queries, no data-layer change). Values the data cannot supply are
 * returned as null and the UI hides that cell/segment (spec §4.1 rule 5).
 */
import { dayKey, parseDate, WEEKDAYS } from './format'

/** Attendance % from attendance rows: حاضر among recorded (لم يرصد excluded). */
export function attendancePercent(portal) {
  const rows = [
    ...(Array.isArray(portal?.attendance) ? portal.attendance : []),
    ...(Array.isArray(portal?.lessonAttendance) ? portal.lessonAttendance : []),
  ]
  let recorded = 0
  let present = 0
  const seen = new Set()
  for (const r of rows) {
    if (!r || typeof r !== 'object') continue
    const status = String(r.status || '')
    if (!status || status === 'لم يرصد') continue
    const key = r.lesson_session_id || r.id || `${r.session_date}|${status}|${r.recorded_at || ''}`
    if (seen.has(key)) continue
    seen.add(key)
    recorded += 1
    if (status === 'حاضر' || status === 'متأخر') present += 1
  }
  if (!recorded) return null
  return Math.round((present / recorded) * 100)
}

/** Rank: the portal RPC's `ranks` are POINT-TIER titles («متميز»…), not
 * positional numbers — the payload carries no positional rank, so the stat
 * cell shows the tier title (label «الرتبة») or hides. Same threshold rule
 * as the old getStudentRank helper. */
export function rankOf(portal) {
  const ranks = Array.isArray(portal?.ranks) ? portal.ranks.filter((r) => r && typeof r === 'object') : []
  if (!ranks.length) return null
  const points = Number(portal?.student?.points) || 0
  let title = ranks[0].title
  for (const r of ranks) { if (points >= Number(r.min)) title = r.title }
  return title || null
}

/** Homework split per §4.2: overdue / today / upcoming / submitted. */
export function groupHomework(homework, now = new Date()) {
  const today = dayKey(now)
  const groups = { overdue: [], today: [], upcoming: [], done: [] }
  for (const h of homework || []) {
    if (!h || typeof h !== 'object') continue
    if (h.done || h.submission) { groups.done.push(h); continue }
    const due = h.due_date ? dayKey(h.due_date) : ''
    if (due && due < today) groups.overdue.push(h)
    else if (due && due === today) groups.today.push(h)
    else groups.upcoming.push(h)
  }
  const byDue = (a, b) => String(a.due_date || '').localeCompare(String(b.due_date || ''))
  groups.overdue.sort(byDue)
  groups.today.sort(byDue)
  groups.upcoming.sort(byDue)
  groups.done.sort((a, b) => String(b.submission?.submitted_at || b.updated_at || '').localeCompare(String(a.submission?.submitted_at || a.updated_at || '')))
  return groups
}

/** Newest-first exam list (exam results already arrive newest-first; be safe). */
export function sortedExams(exams) {
  return [...(exams || [])].filter(Boolean).sort((a, b) => String(b.date || '').localeCompare(String(a.date || '')))
}

/** Mean score percentage across graded exams; null when nothing is gradable. */
export function examAveragePct(exams) {
  const usable = (exams || []).filter((e) => e && Number(e.max) > 0 && Number.isFinite(Number(e.total)))
  if (!usable.length) return null
  const pct = usable.reduce((acc, e) => acc + (Number(e.total) / Number(e.max)) * 100, 0) / usable.length
  return Math.round(pct)
}

/** Today's session vs the next scheduled day — drives the day card. */
export function dayCardData(portal) {
  const s = portal?.sessionToday
  const upcoming = Array.isArray(portal?.upcomingSessions) ? portal.upcomingSessions : []
  const today = dayKey(new Date())
  const ordinalOf = (session) => {
    const sessions = Array.isArray(portal?.lessonSessions) ? portal.lessonSessions : []
    const sorted = sessions.filter(Boolean).sort((a, b) => String(a.session_date || '').localeCompare(String(b.session_date || '')))
    if (session?.id) {
      const idx = sorted.findIndex((l) => l && l.id === session.id)
      if (idx >= 0) return idx + 1
    }
    // no recorded id → count past recorded sessions for this group + 1
    const group = String(session?.group_name || portal?.student?.group_name || '')
    const past = sorted.filter((l) => l && (!group || String(l.group_name || '') === group) && dayKey(l.session_date) < today).length
    return past + 1
  }
  if (s && dayKey(s.session_date) === today) {
    const idx = ordinalOf(s)
    const topic = String(s.lesson_topic || s.topic || '').trim()
    const title = topic ? `${topic}${idx ? ` — الحصة ${ordinalName(idx)}` : ''}` : 'حصة النهاردة'
    const teacher = portal?.teacherName || ''
    const meta = teacher ? `${teacher}` : ''
    // The portal RPC carries no scheduled lesson_time → the countdown chip
    // renders only when a real timestamp exists (started_at), or «بدأت» when
    // the lesson is open now. A date-only value never fakes a countdown.
    const countdown = s.status === 'open' ? 'بدأت' : (s.started_at ? relativeCountdown(s.started_at) : null)
    return {
      isToday: true,
      kicker: `النهاردة · ${WEEKDAYS[new Date().getDay()]} ${new Date().getDate()} ${monthName(new Date())}`,
      title,
      meta,
      countdown,
      session: s,
    }
  }
  const nextDate = upcoming[0] || null
  if (nextDate) {
    return {
      isToday: false,
      kicker: `الجاية · ${formatKickerDate(nextDate)}`,
      title: 'الحصة القادمة',
      meta: '',
      countdown: null,
      session: null,
      nextDate,
    }
  }
  return null
}

function monthName(d) {
  const MONTHS = ['يناير', 'فبراير', 'مارس', 'أبريل', 'مايو', 'يونيو', 'يوليو', 'أغسطس', 'سبتمبر', 'أكتوبر', 'نوفمبر', 'ديسمبر']
  return MONTHS[d.getMonth()]
}

function formatKickerDate(value) {
  const d = value instanceof Date ? value : parseDate(value)
  if (!d) return ''
  return `${WEEKDAYS[d.getDay()]} ${d.getDate()} ${monthName(d)}`
}

const ORD = ['الأولى', 'الثانية', 'الثالثة', 'الرابعة', 'الخامسة', 'السادسة', 'السابعة', 'الثامنة', 'التاسعة', 'العاشرة', 'الحادية عشر', 'الثانية عشر', 'الثالثة عشر', 'الرابعة عشر', 'الخامسة عشر', 'السادسة عشر', 'السابعة عشر', 'الثامنة عشر', 'التاسعة عشر', 'العشرين']
function ordinalName(n) {
  return ORD[n - 1] || `رقم ${n}`
}

function relativeCountdown(target) {
  const d = parseDate(target)
  if (!d) return null
  const diff = d.getTime() - Date.now()
  if (diff <= 0) return 'بدأت'
  const totalMin = Math.floor(diff / 60000)
  if (totalMin < 1) return 'بدأت'
  const days = Math.floor(totalMin / 1440)
  const hours = Math.floor((totalMin % 1440) / 60)
  const mins = totalMin % 60
  const ar = (n, [one, two, many]) => (n === 1 ? one : n === 2 ? two : `${n} ${many}`)
  const parts = []
  if (days) parts.push(ar(days, ['يوم', 'يومين', 'أيام']))
  if (hours) parts.push(ar(hours, ['ساعة', 'ساعتين', 'ساعات']))
  if (mins && !days) parts.push(ar(mins, ['دقيقة', 'دقيقتين', 'دقايق']))
  return parts.length ? `بعد ${parts.join(' و')}` : 'بدأت'
}

/** Full past-sessions timeline for the sessions screen (gold/danger dots). */
export function sessionTimeline(portal) {
  const records = []
  const sessions = Array.isArray(portal?.lessonSessions) ? portal.lessonSessions : []
  const att = Array.isArray(portal?.lessonAttendance) ? portal.lessonAttendance : []
  for (const l of sessions) {
    if (!l || typeof l !== 'object' || !l.session_date) continue
    records.push(l)
  }
  for (const row of att) {
    if (!row || typeof row !== 'object') continue
    const id = row.lesson_session_id || row.id
    if (!id || records.some((l) => l.id === id)) continue
    records.push({
      id,
      session_date: row.session_date,
      lesson_topic: row.lesson_topic,
      attendance_status: row.status,
      homework_status: row.homework_status,
    })
  }
  const today = dayKey(new Date())
  return records
    .filter((l) => dayKey(l.session_date) < today || l.id === portal?.sessionToday?.id)
    .sort((a, b) => String(b.session_date || '').localeCompare(String(a.session_date || '')))
    .map((l) => ({
      id: l.id,
      title: l.lesson_topic || 'حصة',
      date: l.session_date,
      present: String(l.attendance_status || '') === 'حاضر' || String(l.attendance_status || '') === 'متأخر',
      known: Boolean(l.attendance_status && l.attendance_status !== 'لم يرصد'),
    }))
}
