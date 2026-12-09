// ═══════════════════════════════════════════════════════════════════════════
// SESSION WINDOW (owner live-review items A1 + C17) — derive a session's
// DISPLAY state from its SCHEDULED window, not only from its DB status.
//
// Owner rule (A1): «جارية الآن» only INSIDE the scheduled window, «قادمة»
// before it, «انتهت» after it — a card/workspace opened at 06:00 for a 16:30
// class must never read «جارية الآن · الحصة الحالية».
//
// The DB stores only a scheduled START (group_schedule.lesson_time /
// group_meta.time) — no duration column. The scheduled END is therefore
// derived client-side: start + SESSION_WINDOW_HOURS. No data-layer change.
//
// Owner rule (C17): a session left running closes ITSELF automatically
// AUTO_CLOSE_GRACE_HOURS after its scheduled end — a forgotten session can
// never stay «جارية الآن» forever. The quiet close flips status to
// 'completed', keeps attendance exactly as it was, and sends nothing to
// parents (it never goes through finishLesson's notify path).
// ═══════════════════════════════════════════════════════════════════════════

// Scheduled length of one class. No duration exists anywhere in the data
// layer, so the window end is start + 2h (typical tutoring session).
export const SESSION_WINDOW_HOURS = 2
// Grace after the scheduled end before a forgotten open session self-closes.
export const AUTO_CLOSE_GRACE_HOURS = 6

const pad2 = (n) => String(n).padStart(2, '0')

/** Local (browser) calendar date string for a Date — Cairo wall clock for this user. */
export function localDateStr(d = new Date()) {
  return `${d.getFullYear()}-${pad2(d.getMonth() + 1)}-${pad2(d.getDate())}`
}

/** weekday (0=Sunday) of a YYYY-MM-DD session date, parsed LOCAL, not UTC. */
export function weekdayOf(sessionDate) {
  if (!sessionDate) return null
  const d = new Date(`${String(sessionDate).slice(0, 10)}T00:00:00`)
  return Number.isNaN(d.getTime()) ? null : d.getDay()
}

/**
 * Resolve the scheduled start time ('HH:MM' or 'HH:MM:SS') for one group on
 * one session date: the week schedule row for that date's weekday first,
 * then the saved group meta (only when its saved weekday matches), else null.
 * Pure.
 */
export function scheduledTimeFor(sessionDate, groupName, scheduleRows = [], groupMeta = {}) {
  const wd = weekdayOf(sessionDate)
  if (wd == null) return null
  const row = (Array.isArray(scheduleRows) ? scheduleRows : [])
    .find((r) => r && r.group_name === groupName && Number(r.weekday) === wd)
  if (row?.lesson_time) return String(row.lesson_time).slice(0, 5)
  const meta = groupMeta?.[groupName]
  if (meta && meta.time && (meta.day === undefined || meta.day === '' || Number(meta.day) === wd)) {
    return String(meta.time).slice(0, 5)
  }
  return null
}

/** 'HH:MM' on sessionDate → local Date. null when the time can't be parsed. */
function wallClock(sessionDate, timeStr) {
  const t = String(timeStr || '').slice(0, 5)
  const m = /^(\d{1,2}):(\d{2})$/.exec(t)
  if (!m) return null
  const h = Number(m[1])
  const min = Number(m[2])
  if (Number.isNaN(h) || Number.isNaN(min) || h > 23 || min > 59) return null
  const d = new Date(`${String(sessionDate).slice(0, 10)}T${pad2(h)}:${pad2(min)}:00`)
  return Number.isNaN(d.getTime()) ? null : d
}

/**
 * The scheduled window for one lesson: { start, end } as local Dates,
 * or null when no scheduled time can be resolved at all.
 */
export function scheduledWindowFor(sessionDate, groupName, scheduleRows, groupMeta) {
  const time = scheduledTimeFor(sessionDate, groupName, scheduleRows, groupMeta)
  if (!time || !sessionDate) return null
  const start = wallClock(sessionDate, time)
  if (!start) return null
  const end = new Date(start.getTime() + SESSION_WINDOW_HOURS * 3600 * 1000)
  return { start, end }
}

/**
 * Display state for a session card / workspace header — OWNER RULE A1:
 *   'completed'   lesson row says completed
 *   'upcoming'    open (or not yet opened) and now is BEFORE the window
 *   'live'        open and now INSIDE the window
 *   'ended'       open but now AFTER the window (still editable until the
 *                 quiet auto-close flips it — see WorkspaceStore sweep)
 *   'not_started' no lesson and the window already started/passed
 * `scheduledTime` is the pre-resolved time for the relevant day (the card
 * already knows it); pass null to fall back to schedule resolution.
 */
export function sessionDisplayState({ lesson, sessionDate, groupName, scheduledTime = null, scheduleRows = [], groupMeta = {}, now = new Date() }) {
  if (lesson?.status === 'completed') return 'completed'
  const window0 = scheduledTime
    ? (() => { const s = wallClock(sessionDate, scheduledTime); return s ? { start: s, end: new Date(s.getTime() + SESSION_WINDOW_HOURS * 3600 * 1000) } : null })()
    : scheduledWindowFor(sessionDate, groupName, scheduleRows, groupMeta)
  if (!window0) return lesson ? (lesson.status === 'open' ? 'live' : 'not_started') : 'not_started'
  if (now < window0.start) return 'upcoming'
  if (now <= window0.end) return lesson ? 'live' : 'not_started'
  return lesson ? 'ended' : 'not_started'
}

/**
 * Auto-close deadline for an open lesson (OWNER RULE C17): scheduled end
 * + AUTO_CLOSE_GRACE_HOURS. Falls back to started_at-based scheduling when
 * no scheduled time exists for that group/date. Returns a Date or null.
 */
export function autoCloseDeadlineFor(lesson, scheduleRows = [], groupMeta = {}) {
  if (!lesson?.id || lesson.status !== 'open') return null
  const win = scheduledWindowFor(lesson.session_date, lesson.group_name, scheduleRows, groupMeta)
  if (win) return new Date(win.end.getTime() + AUTO_CLOSE_GRACE_HOURS * 3600 * 1000)
  // No schedule at all → use the moment the session was actually opened.
  if (lesson.started_at) {
    const started = new Date(lesson.started_at)
    if (!Number.isNaN(started.getTime())) {
      const end = new Date(started.getTime() + SESSION_WINDOW_HOURS * 3600 * 1000)
      return new Date(end.getTime() + AUTO_CLOSE_GRACE_HOURS * 3600 * 1000)
    }
  }
  return null
}
