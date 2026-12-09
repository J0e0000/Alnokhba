/**
 * Student/Parent Portal — /qr/:token
 * No authentication required — access is controlled entirely by the token.
 *
 * Shows: student card (name/rank/points), collapsible QR code, today's
 * session status, the weekly lecture table for the student's stage (all the
 * teacher's groups in the student's grade — migration 062), announcements
 * feed, recent activity, homework tasks, exam/quiz results, attendance
 * streak, a WhatsApp button to the teacher, and a "download monthly report"
 * button.
 *
 * Auto-refreshes every 10s while open (safety-net polling) PLUS instantly
 * whenever the teacher's dashboard broadcasts a refresh ping (Round 7) —
 * the teacher marks attendance / finalizes a lesson / sends an announcement
 * and the portal updates within ~a second without any user action. The
 * page also refreshes the moment it becomes visible again after being
 * backgrounded (user switched back to the tab / app).
 */
import { useEffect, useRef, useState, useCallback } from 'react'
import { supabase } from '../lib/supabaseClient'
import { isIOSBrowser, gradeOf } from '../lib/helpers'
import { generateStudentReportPDF } from '../lib/qrPdfWhatsApp'
import { registerStudentPush } from '../lib/pushNotifications'
import { subscribePortalRefresh } from '../lib/portalRealtime'
import PortalApp from '../portal/PortalApp'
import { track } from '../lib/posthog'

const REFRESH_MS = 10000
// PERF (performance round): the teacher's display name is quasi-static — it
// only changes if the teacher renames the account. Re-fetching it every 10s
// alongside the live data is pure waste, so background ticks reuse a cached
// value for up to 10 minutes. Initial load and tab-return always re-fetch.
const TEACHER_NAME_TTL_MS = 10 * 60 * 1000

export default function PublicQRPage() {
  const [state, setState] = useState('loading') // loading | ready | not_found | error
  const [errorMsg, setErrorMsg] = useState('')
  // §5 (Appendix A): a background-refresh failure shows the inline danger
  // strip WITHOUT blanking existing content; the next success clears it.
  const [refreshError, setRefreshError] = useState(false)
  const [showQR, setShowQR] = useState(false)
  const [qrDataUrl, setQrDataUrl] = useState('')
  const [downloading, setDownloading] = useState(false)
  const [markingTaskId, setMarkingTaskId] = useState(null)
  // Parents who already granted browser permission never see the enable ask again.
  const [parentPushEnabled, setParentPushEnabled] = useState(() => typeof Notification !== 'undefined' && Notification.permission === 'granted')
  const [parentPushBusy, setParentPushBusy] = useState(false)
  const [parentPushMessage, setParentPushMessage] = useState('')
  const [linkCopied, setLinkCopied] = useState(false)
  // Appendix A §3.12/§6.1 — the push ask is ONE quiet row at the bottom of
  // home. The old load-time modal and the banner are GONE (deliberate
  // departure 1); dismissing stores a persistent flag and the row never
  // returns on that device. No permission prompt is ever raised on load.
  const [pushDismissed, setPushDismissed] = useState(() => {
    try { return localStorage.getItem('portal_push_dismissed') === '1' } catch { return false }
  })
  const pushAutoRegisterTried = useRef(false)

  const tokenRef = useRef('')
  // FIX (refresh race): a background poll that started BEFORE the parent tapped a
  // button can resolve AFTER the optimistic update and silently revert it
  // ("interaction looks like it failed"). A monotonic request id ensures only the
  // latest response is applied, and the optimistic merge below keeps just-made
  // interaction state visible until the next successful refresh confirms it.
  const loadSeqRef = useRef(0)
  const optimisticRef = useRef({ homeworkDoneIds: new Set(), readNotifIds: new Set(), allRead: false })
  // FIX (iOS transient-network error page): a background tab resuming on iOS
  // Safari, or a brief cellular drop, can make the very first request fail
  // even though the token/RPC are fine — this used to go straight to the
  // "حدث خطأ" screen on one bad round-trip. Retry once automatically before
  // showing the error state; only a second consecutive failure counts.
  const retryCountRef = useRef(0)
  // PERF (performance round): cached teacher display name (quasi-static data)
  // and a stable JSON snapshot of the last applied portal object. A background
  // refresh that produces IDENTICAL data must not re-render the whole page
  // every 10 seconds — the snapshot comparison makes the refresh a true no-op
  // until something actually changes on the server.
  const teacherNameCacheRef = useRef({ name: null, at: 0 })
  const portalSnapshotRef = useRef('')
  // «آخر تحديث» footer time = last successful data refresh.
  const refreshedAtRef = useRef(null)

  const [portal, setPortal] = useState(null)
  // portal = { student, teacherId, ranks, whatsappNumber, sessionToday,
  //            upcomingSessions, announcements, activity, homework,
  //            examResults, streak }

  const load = useCallback(async (isBackgroundRefresh = false, reason = '') => {
    const token = tokenRef.current
    if (!token) return
    const seq = ++loadSeqRef.current
    try {
      // ── SECURITY + BACKWARD COMPAT (migration_019 + 020 + 021) ──
      // The portal uses a single SECURITY DEFINER RPC. The RPC:
      //   1) Tries to validate the token against student_qr_tokens (revoked_at is null)
      //   2) If not found, tries to interpret the token as a student_id (UUID)
      //      — this is the "backward compat" path that keeps old QR links
      //      (generated before migration_019) working forever.
      //   3) Returns ONLY the data that this specific token/student is authorized
      //      to see — one student + that student's related records, filtered by
      //      the student's teacher_id on the server.
      //   4) Returns null only if BOTH paths fail (genuine invalid input).
      //
      // This eliminates the cross-tenant data leak (migration_019) while keeping
      // every existing QR link working (migration_020 + 021).
      // PERF (performance round): the three RPCs used to run SEQUENTIALLY
      // (data → access → teacher-name): 3 serial round-trips per 10s poll.
      // They are independent of each other, so they now run in ONE parallel
      // batch — same error semantics (data RPC gates validity; the other two
      // are optional and individually tolerated).
      const tnCachePre = teacherNameCacheRef.current
      const tnCacheFreshPre = tnCachePre.name !== null && (Date.now() - tnCachePre.at) < TEACHER_NAME_TTL_MS
      const needTeacherName = !isBackgroundRefresh || reason === 'visible' || !tnCacheFreshPre
      const [dataRes, accessRes, teacherNameRes, standaloneRes, onlineRes, stageScheduleRes] = await Promise.all([
        supabase.rpc('get_student_portal_data', { p_token: token }),
        supabase.rpc('get_student_portal_access', { p_token: token }),
        needTeacherName ? supabase.rpc('get_portal_teacher_name', { p_token: token }) : Promise.resolve(null),
        // Standalone exam results (migration_052) — OPTIONAL like the other two:
        // if the RPC is missing (migration not run yet) the card just hides.
        supabase.rpc('get_student_standalone_exams', { p_token: token }),
        // Online exams (migration_057) — OPTIONAL: list without questions
        // (questions are only returned by start_online_exam when the timer starts).
        supabase.rpc('get_student_online_exams', { p_token: token }),
        // Weekly lecture table for the student's stage (migration_062) — OPTIONAL:
        // if the RPC is missing (migration not run yet) the card just hides.
        supabase.rpc('get_student_stage_schedule', { p_token: token }),
      ])
      if (standaloneRes?.error) console.warn('[PublicQRPage] optional standalone-exams RPC failed:', standaloneRes.error.message || standaloneRes.error)
      if (onlineRes?.error) console.warn('[PublicQRPage] optional online-exams RPC failed:', onlineRes.error.message || onlineRes.error)
      if (stageScheduleRes?.error) console.warn('[PublicQRPage] optional stage-schedule RPC failed:', stageScheduleRes.error.message || stageScheduleRes.error)
      const onlineResults = (!onlineRes?.error && onlineRes?.data) ? { serverNow: onlineRes.data.server_now, exams: asArray(onlineRes.data.exams) } : null
      // Stage lecture table (migration_062): null = RPC missing/failed → the
      // whole section hides (same graceful-degradation rule as 052/057).
      const stageScheduleData = (!stageScheduleRes?.error && stageScheduleRes?.data && typeof stageScheduleRes.data === 'object' && !Array.isArray(stageScheduleRes.data))
        ? stageScheduleRes.data
        : null
      const stageSchedule = stageScheduleData ? buildStageScheduleRows(stageScheduleData.schedule) : null
      const stageName = stageScheduleData ? asText(stageScheduleData.stage) : null
      const { data: payload, error } = dataRes
      if (error) {
        console.error('[PublicQRPage] RPC error:', error.message || error, 'code:', error.code)
        if (!isBackgroundRefresh) {
          if (retryCountRef.current < 1) {
            // First failure on a foreground load: assume a transient blip
            // (common right after iOS wakes a backgrounded tab) and retry
            // once, silently, before showing the error screen.
            retryCountRef.current += 1
            setTimeout(() => { if (seq === loadSeqRef.current) load(false, 'retry') }, 900)
            return
          }
          setState('error')
          // Show a detailed error so the user can report exactly what went wrong
          setErrorMsg(`خطأ في الخادم: ${error.message || 'خطأ غير معروف'} (كود: ${error.code || '؟'})`)
        } else {
          setRefreshError(true)
        }
        return
      }
      retryCountRef.current = 0
      // A newer load started — discard this stale response so it cannot
      // overwrite interaction state that was applied after this request began.
      if (seq !== loadSeqRef.current) return

      if (!payload) {
        // Both paths failed — token is neither in student_qr_tokens nor a valid
        // student UUID. This is a genuine "invalid link" case.
        console.warn('[PublicQRPage] RPC returned null for token:', token)
        if (!isBackgroundRefresh) setState('not_found')
        return
      }

      // Validate that payload has the expected shape before using it
      if (!payload.student || !payload.student.id) {
        console.error('[PublicQRPage] RPC returned malformed payload:', payload)
        if (!isBackgroundRefresh) {
          setState('error')
          setErrorMsg('البيانات المرتجعة من الخادم غير صحيحة. تواصل مع الدعم.')
        }
        return
      }

      const student = payload.student
      const access = accessRes?.data ?? null
      if (accessRes?.error) console.warn('[PublicQRPage] optional access RPC failed:', accessRes.error.message || accessRes.error)
      // The teacher NAME is quasi-static: reuse the cache on background ticks
      // (within the TTL), and always re-fetch on the initial load or when the
      // tab just became visible again (reason === 'visible').
      let teacherName = teacherNameCacheRef.current.name
      if (teacherNameRes) {
        if (teacherNameRes.error) {
          console.warn('[PublicQRPage] optional teacher-name RPC failed:', teacherNameRes.error.message || teacherNameRes.error)
        } else {
          teacherName = teacherNameRes.data
          teacherNameCacheRef.current = { name: teacherNameRes.data, at: Date.now() }
        }
      }
      // Re-check after the optional RPCs: if a newer load started while these
      // were in flight, drop this response.
      if (seq !== loadSeqRef.current) return
      const ranks = asArray(payload.ranks)
      // Tolerate both field-name styles (older RPC returns whatsapp_number,
      // a newer variant returns whatsappNumber).
      const whatsappNumber = payload.whatsapp_number || payload.whatsappNumber || ''
      const attendance = asArray(payload.attendance).filter((r) => r && typeof r === 'object')
      const lessonAttendance = asArray(payload.lesson_attendance).filter((r) => r && typeof r === 'object')
      const behavior = asArray(payload.behavior).filter((r) => r && typeof r === 'object')
      // Announcements: older RPC exposes `message`, a newer variant `body`.
      const announcements = asArray(payload.announcements).filter((a) => a && typeof a === 'object').map((a) => ({ ...a, title: asText(a.title), message: asText(a.message ?? a.body) }))
      const examScores = asArray(payload.exam_scores || payload.examResults).filter((s) => s && typeof s === 'object')
      // FIX (ghost lesson shadowing): an auto-created empty OPEN lesson used to
      // win over the real saved lesson. If the lesson row from the data RPC is an
      // empty stub, enrich it with the teacher's saved topic/homework/video from
      // the access RPC copy (sourced from the finalized session log) so the
      // portal keeps showing the latest REAL lesson content.
      const rawSessionToday = payload.session_today || payload.session_log || null
      const accessSessionToday = rawAccessFallbackSession(access)
      const isLessonStub = (row) => Boolean(row) && (row.status === 'open' || !row.status) && !row.lesson_topic && !row.homework_text && (!row.attendance_status || row.attendance_status === 'لم يرصد')
      const sessionToday = (rawSessionToday && isLessonStub(rawSessionToday) && accessSessionToday && (accessSessionToday.lesson_topic || accessSessionToday.homework_text))
        ? {
            ...rawSessionToday,
            lesson_topic: accessSessionToday.lesson_topic || rawSessionToday.lesson_topic,
            homework_text: accessSessionToday.homework_text || rawSessionToday.homework_text,
            video_link: accessSessionToday.video_link || rawSessionToday.video_link,
            session_date: accessSessionToday.session_date || rawSessionToday.session_date,
          }
        : (rawSessionToday || accessSessionToday)
      // The portal shows one source of truth: the latest lesson state. An open lesson with no record is neutral, not absent.
      // FIX ('لم يرصد' shadowing): 'لم يرصد' means "no record yet" but it is a
      // truthy string, so it used to block the fallback to the student's most
      // recent real attendance record — the portal then showed "unrecorded"
      // forever even when attendance existed. Treat it as missing.
      const rawAtt = sessionToday?.attendance_status
      const finalAttendanceStatus = (rawAtt && rawAtt !== 'لم يرصد') ? rawAtt : (attendance[0]?.status || lessonAttendance[0]?.status || 'لم يرصد')
      const rawHw = sessionToday?.homework_status
      const finalHomeworkStatus = (rawHw && rawHw !== 'لم يرصد') ? rawHw : (lessonAttendance[0]?.homework_status || 'لم يرصد')
      // FIX (portal crash): name must be a string for .trim(), and points must
      // be renderable (an object value would crash React's child rendering).
      const safePoints = Number(student.points)
      const finalStudent = {
        ...student,
        name: asText(student.name),
        points: Number.isFinite(safePoints) ? safePoints : 0,
        attendance_status: finalAttendanceStatus,
        hw_status: finalHomeworkStatus,
      }
      const finalActivity = finalAttendanceStatus === 'لم يرصد' ? [] : buildActivityFeed([{ status: finalAttendanceStatus, recorded_at: sessionToday?.updated_at || sessionToday?.ended_at || attendance[0]?.recorded_at }], [])
      const rawAccess = access && typeof access === 'object' ? access : {}
      const accessStatus = {
        paymentStatus: rawAccess.paymentStatus || rawAccess.payment_status || 'unpaid',
        entryAllowed: rawAccess.entryAllowed ?? rawAccess.entry_allowed ?? true,
        blockedByWarnings: rawAccess.blockedByWarnings ?? rawAccess.blocked_by_warnings ?? false,
        warnings: Number(rawAccess.warnings ?? student.warnings ?? 0),
        maxWarnings: Number(rawAccess.maxWarnings ?? rawAccess.max_warnings ?? 3),
        lessonPrice: Number(rawAccess.lessonPrice ?? rawAccess.lesson_price ?? 0),
        totalPaid: Number(rawAccess.totalPaid ?? rawAccess.total_paid ?? 0),
        paymentCount: Number(rawAccess.paymentCount ?? rawAccess.payment_count ?? 0),
        sessionToday: rawAccess.sessionToday || rawAccess.session_today || null,
      }
      const scheduledWeekdays = asArray(payload.schedule).filter((r) => r && typeof r === 'object').map((r) => r.weekday).filter(Number.isInteger).sort((a, b) => a - b)
      // Tolerate both homework shapes: the split homework_tasks + homework_status
      // pair, or a single combined homework array with an is_done flag per row.
      const homeworkTasks = asArray(payload.homework_tasks || payload.homework).filter((t) => t && typeof t === 'object')
      const homeworkStatus = asArray(payload.homework_status).filter((t) => t && typeof t === 'object')

      // Compute exam results (max score = max_per_section * sections_count)
      const examResults = examScores.map((s) => {
        const sectionsCount = (s.exam_sections || (Array.isArray(s.sections) ? s.sections : []) || []).length || 1
        const perSection = s.exam_max_per_section ?? s.max_score_per_section ?? s.max_score ?? 0
        const max = typeof perSection === 'number' && Number.isFinite(s.max) && s.max > 0 ? s.max : perSection * sectionsCount
        return {
          id: s.id ?? s.exam_id,
          title: asText(s.exam_title || s.title || 'امتحان'),
          total: asNum(s.total_score ?? s.total),
          max,
          date: s.created_at,
        }
      })

      // Standalone exams (الامتحانات المنفصلة): every row = the student took
      // the exam. 056: server computes the PARTIAL percentage (over attempted
      // sections) + grade — we use it directly; legacy scalar exams fall back
      // to the client-side first-match-from-top rule.
      const standaloneResults = asArray(standaloneRes?.data).filter((r) => r && typeof r === 'object').map((r) => {
        const max = asNum(r.max_score)
        const score = asNum(r.score)
        const sections = Array.isArray(r.sections) ? r.sections : []
        const attemptedMax = asNum(r.attempted_max)
        const serverPct = r.percentage != null ? asNum(r.percentage) : null
        const pct = serverPct != null ? serverPct : (max > 0 ? Math.round((score / max) * 1000) / 10 : null)
        const grade = r.grade || (max > 0 ? gradeOf(score, max, Array.isArray(r.grade_scale) ? r.grade_scale : []) : '')
        const partial = sections.length > 0 && asNum(r.attempted_count) < sections.length
        return {
          id: r.exam_id,
          title: asText(r.title || 'امتحان'),
          score,
          max,
          attemptedMax,
          date: r.exam_date || r.graded_at,
          grade,
          pct,
          partial,
        }
      })

      // Map homework tasks with their done status
      const homeworkStatusByTask = {}
      for (const hs of homeworkStatus) homeworkStatusByTask[hs.task_id] = hs.done
      const homework = homeworkTasks.map((t) => ({ ...t, title: asText(t.title), done: !!(homeworkStatusByTask[t.id] ?? t.is_done) }))
      // FIX (refresh race): keep the just-made interaction state visible — a
      // background refresh that raced the tap would otherwise flip a "done"
      // homework row back to the unchecked state for up to 10 seconds.
      const optimistic = optimisticRef.current
      if (optimistic.homeworkDoneIds.size > 0) {
        for (const task of homework) if (optimistic.homeworkDoneIds.has(task.id)) task.done = true
      }

      // Attendance streak: count consecutive 'حاضر' from most recent record.
      // TASK44d: skip FUTURE-dated pre-records — the auto-recorded homework row
      // (واجب إلكتروني) for the NEXT session is created with 'لم يرصد' before
      // that lesson is held; counting it would zero everyone's streak.
      const todayParts = new Date()
      const todayLocal = `${todayParts.getFullYear()}-${String(todayParts.getMonth() + 1).padStart(2, '0')}-${String(todayParts.getDate()).padStart(2, '0')}`
      let streak = 0
      for (const rec of attendance) {
        if (!rec) continue
        if (rec.session_date && String(rec.session_date).slice(0, 10) > todayLocal) continue
        if (rec.status !== 'حاضر') break
        streak++
      }

      // Upcoming sessions: next occurrences of scheduled weekdays
      const upcomingSessions = buildUpcomingSessions(scheduledWeekdays, 3)

      // Apply the optimistic notification-read state over the fresh server data
      // so a background refresh can't revert a just-tapped "mark as read".
      const freshNotifications = asArray(payload.notifications).filter((n) => n && typeof n === 'object')
      const mergedNotifications = freshNotifications.map((n) => ({
        ...n,
        title: asText(n.title),
        body: asText(n.body),
        ...(((optimistic.allRead || optimistic.readNotifIds.has(n.id)) && { is_read: true }) || {}),
      }))
      const serverUnread = Number(payload.unreadNotificationCount ?? payload.unread_notification_count ?? 0)
      const optimisticUnread = freshNotifications.filter((n) => !n.is_read && !optimistic.readNotifIds.has(n.id)).length
      const unreadNotificationCount = optimistic.allRead ? 0 : Math.min(serverUnread, Math.max(optimisticUnread, serverUnread - optimistic.readNotifIds.size))

      const nextPortal = {
        student: finalStudent,
        teacherId: student.teacher_id,
        ranks,
        whatsappNumber,
        sessionToday: sessionToday || accessStatus.sessionToday || null,
        lessonSessions: asArray(payload.lesson_sessions),
        lessonAttendance,
        upcomingSessions,
        announcements,
        activity: [...finalActivity, ...buildActivityFeed([], behavior)],
        homework,
        examResults,
        standaloneExams: standaloneResults,
        onlineExams: onlineResults,
        stageSchedule,
        stageName,
        streak,
        tokenSource: payload.token_source || 'db',
        accessStatus,
        paymentSummary: { totalPaid: accessStatus.totalPaid, paymentCount: accessStatus.paymentCount },
        lessonPrice: accessStatus.lessonPrice,
        teacherName: teacherName || '',
        notifications: mergedNotifications,
        unreadNotificationCount: Math.max(0, unreadNotificationCount),
        branding: payload.branding || null,
      }
      // PERF (performance round): skip the state update when a BACKGROUND
      // refresh produced data identical to what is already on screen — the
      // portal used to re-render every 10 seconds even when nothing changed.
      // Fresh loads and instant refreshes always apply.
      setRefreshError(false)
      refreshedAtRef.current = new Date()
      if (isBackgroundRefresh) {
        let snapshot = ''
        try { snapshot = JSON.stringify(nextPortal) } catch { snapshot = '' }
        if (snapshot && snapshot === portalSnapshotRef.current) {
          setState('ready')
          return
        }
        portalSnapshotRef.current = snapshot
      }
      setPortal(nextPortal)
      setState('ready')
    } catch (err) {
      console.error('Portal load error:', err)
      if (!isBackgroundRefresh) {
        // Same one-shot retry as the RPC-error path above — a thrown fetch
        // exception (e.g. the network request itself failing right after an
        // iOS tab resumes) is just as likely to be a transient blip.
        if (retryCountRef.current < 1) {
          retryCountRef.current += 1
          setTimeout(() => { if (seq === loadSeqRef.current) load(false, 'retry') }, 900)
          return
        }
        setState('error')
        setErrorMsg('حدث خطأ أثناء التحميل')
      } else {
        setRefreshError(true)
      }
    }
  }, [])

  useEffect(() => {
    const token = window.location.pathname.replace(/^\/qr\//, '').split('?')[0]
    tokenRef.current = token
    if (!token) { setState('not_found'); return }

    load()
    const interval = setInterval(() => {
      // PERF (performance round): a hidden tab renders nothing, and the
      // visibilitychange handler below refreshes the instant the tab comes
      // back — so polling while hidden is pure waste (a backgrounded portal
      // used to burn ~18 requests/minute for hours). Mobile browsers already
      // throttle hidden timers; this makes the skip explicit and immediate.
      if (document.visibilityState === 'visible') load(true)
    }, REFRESH_MS)
    return () => clearInterval(interval)
  }, [load])

  // ── Instant refresh (Round 7) ────────────────────────────────────────────
  // a) Teacher broadcast pings: the dashboard broadcasts "data changed" the
  //    moment the teacher saves anything; re-fetch immediately (debounced
  //    so a burst of marks doesn't spam the RPC).
  const instantRefreshTimerRef = useRef(null)
  const lastInstantRefreshAtRef = useRef(0)
  const scheduleInstantRefresh = useCallback((reason = 'ping') => {
    if (instantRefreshTimerRef.current) return // already scheduled — debounce
    instantRefreshTimerRef.current = setTimeout(() => {
      instantRefreshTimerRef.current = null
      // The 10s poll may have JUST run — don't double-fetch within 1.5s.
      if (Date.now() - lastInstantRefreshAtRef.current < 1500) return
      lastInstantRefreshAtRef.current = Date.now()
      load(true, reason)
    }, 450)
  }, [load])
  useEffect(() => () => { if (instantRefreshTimerRef.current) clearTimeout(instantRefreshTimerRef.current) }, [])

  // Product analytics: count real parent-portal opens (fires on the loading →
  // ready transition only — background refreshes keep the same state value).
  useEffect(() => {
    if (state === 'ready') track('student_portal_opened')
  }, [state])

  const portalTeacherId = portal?.teacherId || null
  useEffect(() => {
    if (!portalTeacherId) return undefined
    const unsubscribe = subscribePortalRefresh(portalTeacherId, () => {
      scheduleInstantRefresh('teacher-ping')
    })
    return unsubscribe
  }, [portalTeacherId, scheduleInstantRefresh])

  // b) Returning to the tab/app: refresh immediately — the student switched
  //    away, the teacher changed something, and the poll timer was frozen
  //    while the page was hidden (mobile browsers pause timers in background
  //    tabs, so without this the page could show stale data for a long time).
  useEffect(() => {
    const onVisibility = () => {
      // scheduleInstantRefresh('visible') routes into load(true, 'visible'),
      // which also force-refreshes the cached teacher name on tab return.
      if (document.visibilityState === 'visible') scheduleInstantRefresh('visible')
    }
    document.addEventListener('visibilitychange', onVisibility)
    return () => document.removeEventListener('visibilitychange', onVisibility)
  }, [scheduleInstantRefresh])

  // Generate QR image lazily, only when the section is expanded.
  // FIX (QR content): the QR now encodes the ACTUAL portal link (the current
  // page URL, which already carries the token) instead of the raw student UUID.
  // Previously scanning the downloaded QR produced a plain UUID text blob — not
  // a link — so the parent could not open the portal from it.
  // FIX (scanability): quiet zone raised 1 → 4 modules (spec default) so
  // screenshots and printed copies scan reliably.
  const portalLink = `${window.location.origin}${window.location.pathname}`
  useEffect(() => {
    if (!showQR || qrDataUrl || !portal?.student?.id) return
    // PERF: qrcode loads on demand — only when the parent expands the QR
    // section (it used to be a static import on the portal page).
    import('qrcode').then(({ default: QRCode }) => QRCode.toDataURL(portalLink, {
      width: 320, margin: 4,
      color: { dark: '#0B1F3A', light: '#FFFFFF' },
      errorCorrectionLevel: 'M',
    })).then(setQrDataUrl).catch(() => {})
  }, [showQR, qrDataUrl, portal, portalLink])

  const handleDownloadQR = () => {
    if (!qrDataUrl) return
    const a = document.createElement('a')
    a.href = qrDataUrl
    a.download = `QR_${portal?.student?.name || 'student'}.png`
    document.body.appendChild(a)
    a.click()
    document.body.removeChild(a)
  }

  // FIX (copy from the student side): the portal never showed its own URL and
  // had no copy/share — the parent could only re-open the original WhatsApp
  // message. Now the link is visible text with one-tap copy + native share.
  const handleCopyLink = async () => {
    if (!portalLink) return
    let ok = false
    try { await navigator.clipboard.writeText(portalLink); ok = true } catch {
      try {
        const ta = document.createElement('textarea')
        ta.value = portalLink
        ta.style.position = 'fixed'; ta.style.opacity = '0.01'
        document.body.appendChild(ta); ta.select()
        ok = document.execCommand('copy')
        document.body.removeChild(ta)
      } catch { ok = false }
    }
    setLinkCopied(ok)
    setTimeout(() => setLinkCopied(false), 2200)
  }

  const handleShareLink = async () => {
    if (!portalLink) return
    if (navigator.share) {
      try { await navigator.share({ title: 'بوابة الطالب — النخبة', url: portalLink }) } catch { /* user cancelled */ }
    } else {
      handleCopyLink()
    }
  }

  const handleDownloadReport = async () => {
    if (!portal?.student || downloading) return
    setDownloading(true)
    try {
      await generateStudentReportPDF(portal.student, {
        ranks: portal.ranks,
        session: portal.sessionToday,
        // FIX (grades missing from the report): the exam scores were already
        // loaded for the portal UI but never reached the PDF narrative — the
        // "النتائج والدرجات" section always said "no exam results" even when
        // the student had real exams. The narrative now averages them and
        // names the latest exam with its grade.
        examScores: portal.examResults,
        today: new Date().toLocaleDateString('ar-EG-u-nu-latn', { year: 'numeric', month: 'long', day: 'numeric' }),
        download: true,
      })
    } catch (err) {
      console.error('Report generation error:', err)
    } finally {
      setDownloading(false)
    }
  }

  const handleMarkHomeworkDone = async (taskId) => {
    if (!tokenRef.current || markingTaskId) return

    // The mark_homework_done RPC verifies the token server-side and only
    // marks the task as done if the task belongs to the same teacher as
    // the student identified by the token. The previous "stateless mode"
    // fallback (where the token was a raw student_id) is gone — see
    // migration_019. We no longer need a special branch for it.
    setMarkingTaskId(taskId)
    try {
      const { error } = await supabase.rpc('mark_homework_done', {
        p_task_id: taskId,
        p_student_token: tokenRef.current,
      })
      if (!error) {
        // Record the optimistic state so a background refresh that raced this
        // tap cannot flip the row back to unchecked.
        optimisticRef.current.homeworkDoneIds.add(taskId)
        setPortal((prev) => prev
          ? { ...prev, homework: prev.homework.map((h) => h.id === taskId ? { ...h, done: true } : h) }
          : prev)
      } else {
        console.warn('[PublicQRPage] mark_homework_done RPC failed:', error.message)
        window.alert('تعذّر تحديد الواجب كمكتمل. تواصل مع المدرس عبر زر "تواصل مع المستر".')
      }
    } catch (err) {
      // FIX (silent failures): a network exception used to leave the button
      // spinner with no explanation.
      console.error('Mark homework error:', err)
      window.alert('تعذّر تحديد الواجب كمكتمل (مشكلة اتصال). تحقق من الإنترنت وحاول مرة أخرى.')
    } finally {
      setMarkingTaskId(null)
    }
  }

  // ── الواجب التفاعلي (056→058): التسليم انتقل لصفحة مخصصة /hw/:token
  // (Task 44d) — البوابة تبعت للصفحة المخصصة بدل الورقة الجوّه الكارت.

  // ── الامتحان الأونلاين (057): مؤقت سيرفر + حفظ تلقائي + تسليم ──
  // oeActive = { examId, attemptId, questions, answers, deadlineAt, offsetMs, busy, submitting, result }
  // offsetMs = server_now − client_now لحظة البدء → العدّاد دايمًا على ساعة السيرفر.
  const [oeActive, setOeActive] = useState(null)
  const [oeBusy, setOeBusy] = useState(false)
  // Task 44g: لينك إشعار «امتحان نزل» (?exam=ID) → نبرز كارت الامتحان في القائمة
  const [oeHighlightId, setOeHighlightId] = useState(null)
  const oeSaveTimerRef = useRef(null)
  const oeActiveRef = useRef(null)
  oeActiveRef.current = oeActive

  // Task 44g: «ما يعيدش الامتحان من الأول بعد ريفرش» — ماركر محلي صغير بالتوكن
  // فيه examId بس. الإجابات والوقت الحقيقي بيرجعوا من السيرفر لحظة الاستكمال
  // (start_online_exam بيرجّع answers + deadline_at المحفوظين) — فمفيش غش:
  // التصحيح سيرفر-آثوريتيتف من آخر حفظ تلقائي.
  const readOeMarker = () => {
    try {
      const raw = localStorage.getItem(`nokhba_oe_${tokenRef.current}`)
      const m = raw ? JSON.parse(raw) : null
      return m && m.examId ? m : null
    } catch { return null }
  }
  const writeOeMarker = (examId, title) => {
    try {
      if (examId) localStorage.setItem(`nokhba_oe_${tokenRef.current}`, JSON.stringify({ examId, title: title || '', at: Date.now() }))
      else localStorage.removeItem(`nokhba_oe_${tokenRef.current}`)
    } catch { /* خصوصي — نتجاهل */ }
  }

  const startOnlineExam = async (exam, opts = {}) => {
    if (!tokenRef.current || oeBusy) return
    setOeBusy(true)
    setOeHighlightId(null)
    try {
      const { data, error } = await supabase.rpc('start_online_exam', { p_token: tokenRef.current, p_exam_id: exam.id })
      if (error) {
        console.warn('[PublicQRPage] start_online_exam failed:', error.message)
        // Task 44g: الاستكمال التلقائي بعد ريفرش بيتصرّف بهدوء — من غير alert
        if (opts.silent) { writeOeMarker(null); return }
        const msg = /exam_not_open/i.test(error.message) ? 'الامتحان مقفول أو مش فات وقته.'
          : /not_for_your_group/i.test(error.message) ? 'الامتحان ده لمجموعة تانية.'
          : 'تعذر بدء الامتحان — تواصل مع المستر.'
        window.alert(msg)
        return
      }
      if (data?.done) {
        // محاولة منتهية → النتيجة فقط (بدون إعادة)
        writeOeMarker(null)
        setOeActive({
          examId: exam.id, title: exam.title, result: data, questions: [], answers: [],
          deadlineAt: null, offsetMs: 0,
        })
        // echo محلي: حدّث my.status حتى يختفي زر «ابدأ» فورًا
        setPortal((prev) => prev?.onlineExams ? {
          ...prev,
          onlineExams: {
            ...prev.onlineExams,
            exams: prev.onlineExams.exams.map((e) => e.id === exam.id
              ? { ...e, my: { status: data.status, score: data.score, max_score: data.max_score, correct_count: data.correct_count, question_count: data.question_count, submitted_at: data.submitted_at } }
              : e),
          },
        } : prev)
        return
      }
      const questions = Array.isArray(data.questions) ? data.questions : []
      const saved = Array.isArray(data.answers) ? data.answers : []
      const answers = questions.map((_, i) => (Number.isInteger(saved[i]) ? saved[i] : null))
      const offsetMs = data.server_now ? (new Date(data.server_now).getTime() - Date.now()) : 0
      setOeActive({
        examId: exam.id, attemptId: data.attempt_id, title: exam.title, instructions: exam.instructions,
        questions, answers, deadlineAt: new Date(data.deadline_at).getTime(), offsetMs,
        durationMinutes: data.duration_minutes, result: null,
      })
      // Task 44g: ماركر الاستكمال — الريفرش بعد كده يرجّعك لنفس السؤال والإجابات
      writeOeMarker(exam.id, exam.title)
    } finally { setOeBusy(false) }
  }

  const setOeAnswer = useCallback((qIdx, choiceIdx) => {
    setOeActive((prev) => {
      if (!prev) return prev
      const answers = [...prev.answers]
      answers[qIdx] = choiceIdx
      return { ...prev, answers }
    })
  }, [])

  // حفظ تلقائي — Task 44g: 3 طبقات بدل الفاصل الوحيد:
  //   1) كل 10 ثواني أثناء الحل (زي الأول)
  //   2) 2.5 ثانية بعد آخر إجابة (الريفرش مباشرةً بعد ما حليت مايفقدك حاجة)
  //   3) لحظة ما التاب يتخفي/الصفحة تتقفل (mobile background)
  // والسيرفر بيرفض بعد الوقت بهدوء.
  const saveOeAnswers = useCallback(async () => {
    const cur = oeActiveRef.current
    if (!cur?.attemptId || cur.result || !tokenRef.current) return
    try {
      await supabase.rpc('autosave_online_exam_answers', {
        p_token: tokenRef.current, p_exam_id: cur.examId, p_answers: cur.answers,
      })
    } catch { /* silent — الشبكة ترجع يكمل */ }
  }, [])

  useEffect(() => {
    if (!oeActive || !oeActive.attemptId || oeActive.result) return
    oeSaveTimerRef.current = setInterval(() => { saveOeAnswers() }, 10000)
    return () => clearInterval(oeSaveTimerRef.current)
  }, [oeActive?.attemptId, oeActive?.result, saveOeAnswers])

  useEffect(() => {
    if (!oeActive?.attemptId || oeActive?.result) return
    const t = setTimeout(() => { saveOeAnswers() }, 2500)
    return () => clearTimeout(t)
  }, [oeActive?.answers, oeActive?.attemptId, oeActive?.result, saveOeAnswers])

  useEffect(() => {
    const onHide = () => { if (document.visibilityState === 'hidden') saveOeAnswers() }
    document.addEventListener('visibilitychange', onHide)
    window.addEventListener('pagehide', onHide)
    return () => {
      document.removeEventListener('visibilitychange', onHide)
      window.removeEventListener('pagehide', onHide)
    }
  }, [saveOeAnswers])

  const submitOnlineExam = useCallback(async () => {
    const cur = oeActiveRef.current
    if (!cur || cur.submitting || !tokenRef.current) return
    setOeActive((p) => ({ ...p, submitting: true }))
    try {
      const { data, error } = await supabase.rpc('submit_online_exam', {
        p_token: tokenRef.current, p_exam_id: cur.examId, p_answers: cur.answers,
      })
      if (error) {
        console.warn('[PublicQRPage] submit_online_exam failed:', error.message)
        window.alert('تعذر تسليم الامتحان — جرّب تاني أو تواصل مع المستر.')
        setOeActive((p) => ({ ...p, submitting: false }))
        return
      }
      setOeActive((p) => ({ ...p, result: data, submitting: false }))
      // Task 44g: خلص الامتحان → ماركر الاستكمال مش لازق
      writeOeMarker(null)
      // echo محلي في القائمة
      setPortal((prev) => prev?.onlineExams ? {
        ...prev,
        onlineExams: {
          ...prev.onlineExams,
          exams: prev.onlineExams.exams.map((e) => e.id === cur.examId
            ? { ...e, my: { status: data.status || 'submitted', score: data.score, max_score: data.max_score, correct_count: data.correct_count, question_count: data.question_count, submitted_at: data.submitted_at } }
            : e),
        },
      } : prev)
    } catch (err) {
      console.warn('[PublicQRPage] submit_online_exam threw:', err)
      setOeActive((p) => ({ ...p, submitting: false }))
    }
  }, [])

  // عدّاد الوقت — لما يوصل صفر يتسلّم لوحده (السيرفر بيحسم بالنهاية)
  const oeRemainingMs = oeActive?.deadlineAt ? (oeActive.deadlineAt - (Date.now() + oeActive.offsetMs)) : null
  useEffect(() => {
    if (oeRemainingMs == null || oeRemainingMs > 0 || oeActive?.result) return
    if (oeActive?.attemptId) submitOnlineExam()
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [oeRemainingMs])

  // ── Task 44g: استكمال تلقائي بعد الريفرش + لينك الإشعار ?exam=ID ─────────
  // (أ) ماركر محلي من محاولة شغالة → نستكمل على طول: نفس الأسئلة، الإجابات
  //     المحفوظة على السيرفر، والوقت السيرفر-آثوريتيتف بيكمل من حيث وقف.
  // (ب) ?exam=ID جاي من إشعار «امتحان نزل»:
  //     - محاولة شغالة → استكمال فوري.
  //     - لسه ما بدأش ومتاح → ننزل لكارت الامتحان ونبرزه (الطالب يضغط ابدأ
  //       بنفسه — ما بنشغّلش العداد بدون إذن).
  const oeAutoTriedRef = useRef(false)
  useEffect(() => {
    if (oeAutoTriedRef.current) return
    const exams = portal?.onlineExams?.exams
    if (!Array.isArray(exams)) return // لسه بتحمّل أو RPC غير متاح
    oeAutoTriedRef.current = true
    const byId = (id) => exams.find((e) => e && e.id === id)
    let urlExamId = null
    try { urlExamId = new URLSearchParams(window.location.search).get('exam') } catch { urlExamId = null }
    const marker = readOeMarker()
    const targetId = (marker?.examId && byId(marker.examId) && marker.examId) || (urlExamId && byId(urlExamId) ? urlExamId : null)
    const exam = targetId ? byId(targetId) : null
    // ماركر لمحاولة خلصت/امتحان اتحذف → ننضّفه
    if (marker && (!exam || exam.my?.status !== 'in_progress')) writeOeMarker(null)
    if (!exam) return
    if (exam.my?.status === 'in_progress') {
      startOnlineExam(exam, { silent: true })
    } else if (!exam.my && urlExamId === exam.id && exam.available) {
      setOeHighlightId(exam.id)
      setTimeout(() => {
        try { document.getElementById(`oe-card-${exam.id}`)?.scrollIntoView({ behavior: 'smooth', block: 'center' }) } catch { /* ignore */ }
      }, 450)
    }
    if (urlExamId) {
      try {
        const u = new URL(window.location.href)
        u.searchParams.delete('exam')
        window.history.replaceState({}, '', u)
      } catch { /* ignore */ }
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [portal?.onlineExams])

  const handleEnableParentPush = async () => {
    if (parentPushBusy) return
    if (!tokenRef.current) {
      setParentPushMessage('رابط الطالب لم يجهز بعد. أعد تحميل الصفحة وانتظر اكتمال التحميل ثم حاول مرة أخرى.')
      return
    }
    setParentPushBusy(true)
    setParentPushMessage('جاري طلب إذن الإشعارات وحفظ هذا الجهاز...')
    try {
      const result = await registerStudentPush(tokenRef.current)
      if (result.ok) {
        setParentPushEnabled(true)
        try { localStorage.setItem(`nokhba_push_ok_${tokenRef.current}`, '1') } catch { /* private mode */ }
        setParentPushMessage('تم تفعيل إشعارات هذا الطالب على هذا الجهاز. ستصل التنبيهات حتى عند إغلاق الموقع.')
      } else {
        const messages = {
          denied: 'تم رفض الإذن. افتح إعدادات الموقع في المتصفح، اسمح بالإشعارات، ثم أعد المحاولة.',
          default: 'لم يكتمل تفعيل الإشعارات. تأكد من السماح بالإشعارات لهذا الموقع ثم أعد المحاولة.',
          unsupported: isIOSBrowser()
            ? 'على الآيفون: اضغط زر المشاركة فوق ثم «إضافة إلى الشاشة الرئيسية»، افتح الموقع من الأيقونة الجديدة ثم فعّل الإشعارات.'
            : 'هذا المتصفح لا يدعم إشعارات Push. جرّب Chrome أو Edge على HTTPS.',
          insecure_context: 'يجب فتح الرابط من HTTPS حتى تعمل إشعارات المتصفح.',
          missing_vapid_key: 'لم يتم إعداد مفتاح الإشعارات العام في نسخة الموقع بعد. يحتاج المدرس إلى إضافته في إعدادات النشر.',
          invalid_vapid_key: 'مفتاح الإشعارات العام غير صحيح أو لا يطابق إعدادات الخادم. يحتاج المدرس إلى مراجعة إعدادات VAPID.',
          service_worker_timeout: 'خدمة الموقع لم تجهز بعد. أعد تحميل الصفحة وانتظر ثواني ثم أعد المحاولة.',
          invalid_token: 'رابط الطالب غير صالح أو منتهي. اطلب رابط QR جديدًا من المدرس.',
        }
        setParentPushMessage(messages[result.reason] || messages.default)
      }
    } catch (err) {
      console.error('[PublicQRPage] parent push registration failed:', err)
      setParentPushMessage(String(err?.message || '').includes('subscription_rpc_failed')
        ? 'تم السماح بالإشعارات، لكن لم يتم حفظ الاشتراك. أعد تحميل الصفحة وحاول مرة أخرى.'
        : 'حدث خطأ أثناء تفعيل الإشعارات. أعد تحميل الصفحة وحاول مرة أخرى.')
    } finally { setParentPushBusy(false) }
  }

  // Appendix A §6.1 — NO permission prompt on load. The only automated path
  // left: a device that already granted permission but has no stored
  // subscription registers silently (no browser popup is involved).
  useEffect(() => {
    if (state !== 'ready') return
    if (typeof Notification === 'undefined' || !window.isSecureContext) return
    if (!('serviceWorker' in navigator) || !('PushManager' in window)) return
    let marker = false
    try { marker = localStorage.getItem(`nokhba_push_ok_${tokenRef.current}`) === '1' } catch { /* private mode */ }
    if (Notification.permission === 'granted' && !marker && !pushAutoRegisterTried.current) {
      pushAutoRegisterTried.current = true
      handleEnableParentPush()
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [state])

  // ─── Ready — the approved portal design (Appendix A). Everything below
  // is presentation + internal screen state; the data layer above is
  // untouched. ───
  // Notification read handlers (same RPCs and optimistic merge as before —
  // now driven from the notifications screen via the bell).
  const handleMarkNotifRead = async (notifId) => {
    if (!tokenRef.current) return
    const { error } = await supabase.rpc('mark_notification_read', { p_notification_id: notifId, p_token: tokenRef.current })
    if (error) {
      console.warn('[PublicQRPage] mark_notification_read failed:', error.message)
      return
    }
    optimisticRef.current.readNotifIds.add(notifId)
    setPortal(prev => ({
      ...prev,
      notifications: (prev.notifications || []).map(n => n.id === notifId ? { ...n, is_read: true } : n),
      unreadNotificationCount: Math.max(0, Number(prev.unreadNotificationCount || 0) - 1),
    }))
  }

  const handleMarkAllRead = async () => {
    if (!tokenRef.current) return
    const { error } = await supabase.rpc('mark_all_notifications_read', { p_token: tokenRef.current })
    if (error) {
      console.warn('[PublicQRPage] mark_all_notifications_read failed:', error.message)
      return
    }
    optimisticRef.current.allRead = true
    setPortal(prev => ({
      ...prev,
      notifications: (prev.notifications || []).map(n => ({ ...n, is_read: true })),
      unreadNotificationCount: 0,
    }))
  }

  // Appendix A §3.12 — quiet row dismissal (persistent, per device).
  const dismissQuiet = () => {
    setPushDismissed(true)
    try { localStorage.setItem('portal_push_dismissed', '1') } catch { /* private mode */ }
  }

  // Quiz submission (migration 058) — the SAME RPC the /hw page uses. The
  // optimistic merge keeps the row in «اتسلّم» against racing refreshes.
  const handleSubmitQuiz = async (task, answers) => {
    if (!tokenRef.current) return null
    const questions = Array.isArray(task?.questions) ? task.questions : []
    const answerArr = questions.map((_, i) => (Number.isInteger(answers?.[i]) ? answers[i] : null))
    const { data, error } = await supabase.rpc('submit_homework_task_answers', {
      p_token: tokenRef.current,
      p_task_id: task.id,
      p_answers: answerArr,
    })
    if (error) {
      console.warn('[PublicQRPage] submit_homework_task_answers failed:', error.message)
      throw new Error(error.message)
    }
    optimisticRef.current.homeworkDoneIds.add(task.id)
    setPortal((prev) => prev
      ? {
          ...prev,
          homework: prev.homework.map((h) => h.id === task.id
            ? {
                ...h,
                done: true,
                submission: {
                  score: data?.score,
                  max_score: data?.max_score,
                  correct_count: data?.correct_count,
                  question_count: data?.question_count,
                  submitted_at: data?.submitted_at || new Date().toISOString(),
                },
              }
            : h),
        }
      : prev)
    return data
  }

  return (
    <>
      <PortalApp
        state={state}
        portal={portal ? { ...portal, refreshedAt: refreshedAtRef.current } : null}
        errorMsg={errorMsg}
        refreshError={refreshError}
        onEnablePush={handleEnableParentPush}
        pushEnabled={parentPushEnabled}
        pushMessage={parentPushMessage}
        pushDismissed={pushDismissed}
        onDismissQuiet={dismissQuiet}
        onMarkNotificationRead={handleMarkNotifRead}
        onMarkAllNotificationsRead={handleMarkAllRead}
        onMarkHomeworkDone={handleMarkHomeworkDone}
        onSubmitQuiz={handleSubmitQuiz}
        onStartOnlineExam={startOnlineExam}
        oeHighlightId={oeHighlightId}
        onDownloadReport={handleDownloadReport}
        downloadingReport={downloading}
        onOpenQR={() => setShowQR(true)}
        qrDataUrl={qrDataUrl}
        linkCopied={linkCopied}
        onCopyLink={handleCopyLink}
        onShareLink={handleShareLink}
        onDownloadQR={handleDownloadQR}
        brandingLogoUrl={portal?.branding?.logo_url || '/nokhba-mark.svg'}
      />
      {/* Online exam player overlay (057) — server-deadline countdown, unchanged */}
      {oeActive && (
        <OnlineExamPlayer
          state={oeActive}
          onClose={() => {
            if (oeActive.result || window.confirm('لو خرجت دلوقتي الوقت بيكمل وإجاباتك المحفوظة بتفضل — تخرج؟')) {
              setOeActive(null)
            }
          }}
          onPick={setOeAnswer}
          onSubmit={submitOnlineExam}
        />
      )}
    </>
  )
}

// ═══════════════════════════════════════════════════════════════
// Helpers
// ═══════════════════════════════════════════════════════════════

function asArray(value) {
  return Array.isArray(value) ? value : []
}

// FIX (portal crash): display fields coming from the RPC must never be raw
// objects — React throws "Objects are not valid as a React child" and the
// whole portal falls into the error-boundary screen. Non-objects are coerced
// to String (display-identical to what React would render anyway) so calls
// like student.name.trim() can never throw. null/undefined pass through
// untouched so existing empty-state rendering stays identical.
function asText(value) {
  if (value === null || value === undefined) return value
  if (typeof value === 'object') return ''
  return String(value)
}
function asNum(value) {
  if (value === null || value === undefined) return value
  if (typeof value === 'object') return 0
  return value
}

// Safely extract the optional session copy returned by get_student_portal_access
// (sourced from the finalized session log — it carries the teacher's saved
// topic/homework/video even when the lesson_sessions row is an empty stub).
function rawAccessFallbackSession(access) {
  if (!access || typeof access !== 'object') return null
  return access.sessionToday || access.session_today || null
}

function buildActivityFeed(attendance, behavior) {
  // Keep one final attendance state per lesson/day; never render a present/absent trail for the same day.
  const latestByDay = new Map()
  for (const record of attendance || []) {
    if (!record?.recorded_at || !record.status || record.status === 'لم يرصد') continue
    const dayKey = record.lesson_session_id || new Date(record.recorded_at).toISOString().slice(0, 10)
    const previous = latestByDay.get(dayKey)
    if (!previous || new Date(record.recorded_at) > new Date(previous.recorded_at)) latestByDay.set(dayKey, record)
  }
  const items = [
    ...Array.from(latestByDay.values()).map((a) => ({
      date: a.recorded_at,
      text: a.status === 'حاضر' ? '✔️ سجّل حضور' : a.status === 'غائب' ? '✖️ سجّل غياب' : `تحديث الحضور: ${a.status}`,
      color: a.status === 'حاضر' ? '#22C55E' : a.status === 'غائب' ? '#EF4444' : '#94A3B8',
    })),
    ...(behavior || []).map((b) => ({
      date: b.created_at,
      text: `${b.points_delta >= 0 ? '➕' : '➖'} ${Math.abs(b.points_delta)} نقطة${b.note ? ' — ' + b.note : ''}`,
      color: b.points_delta >= 0 ? '#22C55E' : '#F97316',
    })),
  ]
  items.sort((a, b) => new Date(b.date) - new Date(a.date))
  return items.slice(0, 10)
}

// Stage lecture table (migration 062): raw schedule rows from the RPC —
// [{ group_name, weekday }]. Today's lectures float to the top so
// «محاضرات النهاردة» are the first thing the parent sees; the rest keep the
// week order (الأحد → السبت، 0..6 — same numbering as getDay()). Rows that
// are not well-formed are dropped instead of crashing the portal render.
function buildStageScheduleRows(raw) {
  const today = new Date().getDay()
  return asArray(raw)
    .filter((r) => r && typeof r === 'object' && Number.isInteger(r.weekday) && r.weekday >= 0 && r.weekday <= 6)
    .map((r) => ({ group_name: asText(r.group_name || ''), weekday: r.weekday }))
    .sort((a, b) =>
      ((a.weekday === today) ? 0 : 1) - ((b.weekday === today) ? 0 : 1)
      || a.weekday - b.weekday
      || a.group_name.localeCompare(b.group_name, 'ar'))
}

function buildUpcomingSessions(weekdays, count) {
  if (!weekdays || weekdays.length === 0) return []
  const result = []
  const cursor = new Date()
  cursor.setHours(0, 0, 0, 0)
  cursor.setDate(cursor.getDate() + 1) // start from tomorrow
  let safety = 0
  while (result.length < count && safety < 30) {
    if (weekdays.includes(cursor.getDay())) result.push(new Date(cursor))
    cursor.setDate(cursor.getDate() + 1)
    safety++
  }
  return result
}

// ── مشغّل الامتحان الأونلاين (057): مؤقت سيرفر + حفظ تلقائي + تسليم ──
function OnlineExamPlayer({ state, onClose, onPick, onSubmit }) {
  const [, setTick] = useState(0)
  useEffect(() => {
    const t = setInterval(() => setTick((v) => v + 1), 1000)
    return () => clearInterval(t)
  }, [])
  if (!state) return null
  const { title, instructions, questions, answers, deadlineAt, offsetMs, result, submitting } = state
  const remaining = deadlineAt ? (deadlineAt - (Date.now() + offsetMs)) : null
  const totalSec = remaining != null ? Math.max(0, Math.floor(remaining / 1000)) : null
  const mm = totalSec != null ? Math.floor(totalSec / 60) : null
  const ss = totalSec != null ? totalSec % 60 : null
  const timerColor = totalSec == null ? NAVY : (totalSec > 300 ? NAVY : totalSec > 60 ? GOLD : '#DC2626')
  const answered = (questions || []).filter((_, i) => answers?.[i] != null).length
  const results = Array.isArray(result?.results) ? result.results : null

  return (
    <div style={{ position: 'fixed', inset: 0, zIndex: 80, background: 'rgba(2,6,23,0.6)', display: 'flex', justifyContent: 'center' }}>
      <div style={{ background: '#F8FAFC', width: '100%', maxWidth: 560, overflowY: 'auto', direction: 'rtl', display: 'flex', flexDirection: 'column' }}>
        {/* رأس ثابت: العنوان + العدّاد */}
        <div style={{ position: 'sticky', top: 0, zIndex: 2, background: NAVY, color: '#fff', padding: '12px 16px', display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 10 }}>
          <div style={{ minWidth: 0 }}>
            <p style={{ margin: 0, fontWeight: 800, fontSize: 14, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{title || 'امتحان'}</p>
            {!result && (
              <p style={{ margin: 0, fontSize: 11, opacity: 0.85 }}>
                أجبت {answered} من {(questions || []).length} · الحفظ تلقائي
              </p>
            )}
          </div>
          {remaining != null && !result && (
            <span style={{ background: '#fff', color: timerColor, fontWeight: 900, fontSize: 16, borderRadius: 10, padding: '4px 10px', fontVariantNumeric: 'tabular-nums', minWidth: 64, textAlign: 'center' }}>
              {mm}:{String(ss).padStart(2, '0')}
            </span>
          )}
          <button onClick={onClose} aria-label="إغلاق" style={{ background: 'transparent', border: '1px solid rgba(255,255,255,0.4)', color: '#fff', borderRadius: 8, padding: '4px 8px', cursor: 'pointer', fontWeight: 800 }}>✕</button>
        </div>

        <div style={{ padding: 16, display: 'flex', flexDirection: 'column', gap: 14 }}>
          {result ? (
            /* ── شاشة النتيجة ── */
            <div style={{ background: '#fff', borderRadius: 14, padding: 16, border: '1px solid rgba(148,163,184,0.3)', textAlign: 'center' }}>
              <p style={{ margin: 0, fontSize: 13, fontWeight: 700, color: '#64748B' }}>
                {result.status === 'expired' ? 'انتهى الوقت — اتصححت إجاباتك المحفوظة' : 'تم تسليم الامتحان'}
              </p>
              <p style={{ margin: '8px 0 0 0', fontSize: 30, fontWeight: 900, color: NAVY }}>
                {Number(result.score)} <span style={{ fontSize: 16, color: '#64748B' }}>/ {Number(result.max_score)}</span>
              </p>
              <p style={{ margin: '4px 0 0 0', fontSize: 12, fontWeight: 800, color: GOLD }}>
                {result.correct_count}/{result.question_count} إجابة صحيحة
              </p>
              <button onClick={onClose} style={{ ...goldBtn, marginTop: 12 }}>تم</button>
            </div>
          ) : (
            <>
              {instructions && (
                <p style={{ margin: 0, fontSize: 12, fontWeight: 700, color: '#475569', background: '#fff', border: '1px solid rgba(148,163,184,0.3)', borderRadius: 12, padding: '10px 12px' }}>{instructions}</p>
              )}
              {(questions || []).map((q, qi) => (
                <div key={qi} style={{ background: '#fff', borderRadius: 14, padding: 14, border: '1px solid rgba(148,163,184,0.3)' }}>
                  <p style={{ margin: '0 0 10px 0', fontWeight: 800, fontSize: 14, color: NAVY }}>
                    {qi + 1}. {q.text} <span style={{ fontSize: 11, color: '#64748B' }}>({Number(q.marks) || 1} درجة)</span>
                  </p>
                  <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
                    {(q.choices || []).map((c, ci) => {
                      const picked = answers?.[qi] === ci
                      const mark = results ? (results[qi] === true && picked ? ' ✓' : '') : ''
                      return (
                        <label key={ci} style={{ display: 'flex', alignItems: 'center', gap: 8, cursor: 'pointer', background: picked ? 'rgba(201, 162, 75,0.12)' : 'transparent', borderRadius: 10, padding: '6px 8px', border: picked ? '1px solid rgba(201, 162, 75,0.45)' : '1px solid transparent' }}>
                          <input
                            type="radio"
                            name={`oe-q-${qi}`}
                            checked={picked}
                            onChange={() => onPick(qi, ci)}
                            style={{ width: 16, height: 16, accentColor: NAVY }}
                          />
                          <span style={{ fontSize: 13.5, fontWeight: picked ? 800 : 600, color: picked ? NAVY : '#334155' }}>{c}{mark}</span>
                        </label>
                      )
                    })}
                  </div>
                </div>
              ))}
              <button
                onClick={onSubmit}
                disabled={submitting}
                style={{ ...goldBtn, opacity: submitting ? 0.6 : 1, padding: '12px 16px', fontSize: 14 }}
              >
                {submitting ? '...' : `تسليم الامتحان (${answered}/${(questions || []).length})`}
              </button>
              <p style={{ margin: '-6px 0 0 0', fontSize: 11, color: '#64748B', textAlign: 'center' }}>
                الوقت بيتحسب على السيرفر — لو عدّى هيتم التصحيح من آخر حفظ تلقائي
              </p>
            </>
          )}
        </div>
      </div>
    </div>
  )
}

// ═══════════════════════════════════════════════════════════════
// Style constants still used by OnlineExamPlayer (057) — everything else
// moved to portal/portal.css (Appendix A design system).
// ═══════════════════════════════════════════════════════════════

const NAVY = '#0B1F3A'
const GOLD = '#86651E'
const GOLD_HOVER = '#6E5218'

const goldBtn = {
  background: `linear-gradient(135deg, ${GOLD} 0%, ${GOLD_HOVER} 100%)`,
  color: NAVY, border: 'none', borderRadius: '14px', padding: '12px 32px',
  fontSize: '14px', fontWeight: 800, cursor: 'pointer', fontFamily: "'Cairo', sans-serif",
  width: '100%', maxWidth: '260px',
}
