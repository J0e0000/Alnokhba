import { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react'
import { CK, saveCheckpoint, loadCheckpoint, clearCheckpoint, reconcileQueueState } from '../lib/checkpoints'
import { attachPortalLinksToQueueItems } from '../lib/qrPdfWhatsApp'

// ═══════════════════════════════════════════════════════════════════════════
// UIContext — pure UI state of the new shell (rule 35: UI state ≠ server state).
// Server state lives in WorkspaceStore; this only holds view/navigation state,
// the confirm dialog promise bridge, and the WhatsApp message queue UI.
//
// PERSISTENT CHECKPOINTS (migration 068): the queue keeps its localStorage
// mirror AND a server-side checkpoint (operation_checkpoints) — so refresh,
// navigation, app-switch, temporary disconnects and even LOGOUT never lose
// progress. On login the checkpoint is reconciled against the DB state and
// the queue resumes exactly where it stopped; completed items are never
// re-processed. Every checkpoint call is best-effort (a missing table or
// offline state never blocks the queue).
// ═══════════════════════════════════════════════════════════════════════════

const UIContext = createContext(null)

const QUEUE_KEY = (tid) => `nokhba_message_queue_${tid}`
const NAV_KEY = (tid) => `nokhba_nav_state_${tid || 'anon'}`

// Durable server-side record of each send/skip (best-effort, never blocks
// the queue): the DB row survives device switches and storage clears, so
// "who already received the report" stays true even where localStorage
// doesn't. If migration_043 isn't applied yet, the insert fails silently
// and the queue keeps working exactly as before — the migration can be run
// before or after this code ships, in either order.
const logQueueAdvance = (teacherId, item, status) => {
  try {
    if (!teacherId || !item?.key) return
    import('../lib/supabaseClient')
      .then(({ supabase }) => supabase.from('whatsapp_send_log').insert({
        teacher_id: teacherId,
        student_id: item.key,
        kind: item.kind || (item.qrUrl ? 'qr_link' : 'custom'),
        status,
        lesson_session_id: item.lessonId || null,
        group_name: item.student?.group_name || null,
        message_preview: String(item.message || '').slice(0, 300),
      }))
      .catch(() => { /* table not migrated yet / offline — queue still works */ })
  } catch { /* ignore */ }
}

// WhatsApp send queue — reload-resilience fix: the queue used to live in
// sessionStorage with open:false, so the reload that mobile browsers do when
// the teacher returns from WhatsApp threw the whole batch away and the
// teacher had to rebuild it (re-messaging students who already received the
// report). It now persists to localStorage with the REAL open flag, the
// current index, and a per-item status (sent/skipped/pending), and is
// restored while fresh — the modal reopens exactly where it stopped.
const QUEUE_TTL_MS = 12 * 60 * 60 * 1000

// Reload-resilience (spec: "if the page reloaded make it leave me wherever I
// am"): the active area + open session context persist in localStorage. A
// stored SESSION context is only restored while fresh (12h) — never revive
// yesterday's workspace into today, and never let it CREATE a new lesson.
const SESSION_CONTEXT_TTL_MS = 12 * 60 * 60 * 1000

function readNavState(teacherId) {
  try {
    const raw = localStorage.getItem(NAV_KEY(teacherId))
    if (!raw) return { area: 'home', sessionParams: null }
    const s = JSON.parse(raw)
    if (s?.area === 'session') {
      const fresh = s.savedAt && (Date.now() - new Date(s.savedAt).getTime()) < SESSION_CONTEXT_TTL_MS
      if (!fresh || !s.sessionParams?.groupId) return { area: 'home', sessionParams: null }
    }
    // exam workspace: same 12h freshness — and a half-created exam ('new')
    // is NEVER revived into a form after reload; it starts fresh from Home.
    if (s?.area === 'exam') {
      const fresh = s.savedAt && (Date.now() - new Date(s.savedAt).getTime()) < SESSION_CONTEXT_TTL_MS
      if (!fresh || !s.examParams?.examId || s.examParams.examId === 'new') return { area: 'home', sessionParams: null }
    }
    return { area: s?.area || 'home', sessionParams: s?.sessionParams || null }
  } catch { return { area: 'home', sessionParams: null } }
}

// Valid persisted exam id for the restore path (never 'new' — a half-created
// exam restarts fresh). Complements readNavState which gates area==='exam'.
function safeStoredExamId(teacherId) {
  try {
    const raw = localStorage.getItem(NAV_KEY(teacherId))
    if (!raw) return null
    const s = JSON.parse(raw)
    const id = s?.examParams?.examId
    return id && id !== 'new' ? id : null
  } catch { return null }
}

function readStoredQueue(teacherId) {
  const empty = { open: false, items: [], index: 0, status: [] }
  if (!teacherId) return empty
  try {
    const raw = localStorage.getItem(QUEUE_KEY(teacherId))
    if (!raw) return empty
    const q = JSON.parse(raw)
    const fresh = q?.savedAt && Date.now() - new Date(q.savedAt).getTime() < QUEUE_TTL_MS
    if (!fresh || !Array.isArray(q.items) || !q.items.length) return empty
    const status = Array.isArray(q.status) && q.status.length === q.items.length ? q.status : q.items.map(() => 'pending')
    // Finished batch → discard. Mid-queue with the modal open → resume it.
    if (q.index >= q.items.length) return empty
    const resumeOpen = q.open === true
    return { open: resumeOpen, items: q.items, index: Math.min(Math.max(0, q.index | 0), q.items.length - 1), status }
  } catch { return empty }
}

export function UIProvider({ teacherId, children }) {
  // area: 'home' | 'session' | 'exam' | 'students' | 'history' | 'reports' | 'analytics' | 'settings'
  const [area, setAreaState] = useState(() => readNavState(teacherId).area)
  const [sessionParams, setSessionParams] = useState(() => readNavState(teacherId).sessionParams)
  const [examParams, setExamParams] = useState(() => (readNavState(teacherId).area === 'exam' ? { examId: safeStoredExamId(teacherId) } : null))
  // مساحة الواجبات التفاعلية (056) — نفس نمط الامتحان المنفصل (persist بعد reload)
  const [taskParams, setTaskParams] = useState(() => (readNavState(teacherId).area === 'task' ? { taskId: readNavState(teacherId).taskParams?.taskId || 'new' } : null))
  // مساحة الامتحانات الأونلاين (057) — نفس العقد
  const [oeParams, setOeParams] = useState(() => (readNavState(teacherId).area === 'onlineExam' ? { examId: readNavState(teacherId).oeParams?.examId || 'new' } : null))
  const [historyStudentId, setHistoryStudentId] = useState(null)
  const [historyOpen, setHistoryOpen] = useState(false)
  // فريق التحليل deep-open intent: the notification center (and any helper
  // entry) bumps this counter to land the teacher on the insights TAB inside
  // Settings — SettingsArea watches the counter and switches tabs itself.
  const [insightsIntent, setInsightsIntent] = useState(0)
  const [tourActive, setTourActive] = useState(false)
  const [confirmState, setConfirmState] = useState(null)
  const [queue, setQueue] = useState(() => readStoredQueue(teacherId))
  // Session-recovery notice: set when the queue was restored from the SERVER
  // checkpoint (cross-device / cleared storage) — the shell shows a small
  // «تم استعادة قائمتك السابقة» banner once. Local-only reloads don't need a
  // banner (the modal / resume chip already resumes visibly).
  const [queueRestored, setQueueRestored] = useState(false)
  // Keys already recorded as sent in whatsapp_send_log during the last 24h —
  // idempotency hint so a resumed batch never re-sends blindly.
  const [queueSentKeys, setQueueSentKeys] = useState(() => new Set())

  // ── CHECKPOINT RESTORE (migration 068) ────────────────────────────────────
  // On login/teacherId change: reconcile the server checkpoint with the
  // localStorage mirror (newer wins — see reconcileQueueState) and resume.
  // Logout/session expiry never deleted the row, so returning AFTER logging
  // out still restores the exact position (re-auth required to see it).
  useEffect(() => {
    if (!teacherId) return
    let alive = true
    ;(async () => {
      let localRaw = null
      try {
        const raw = localStorage.getItem(QUEUE_KEY(teacherId))
        localRaw = raw ? JSON.parse(raw) : null
      } catch { localRaw = null }
      const remote = await loadCheckpoint(teacherId, CK.MESSAGE_QUEUE)
      if (!alive) return
      const { state, restored, source } = reconcileQueueState(localRaw, remote)
      if (source === 'db') {
        // Server is newer — refresh the localStorage mirror so both agree.
        try { localStorage.setItem(QUEUE_KEY(teacherId), JSON.stringify({ ...state, savedAt: new Date().toISOString() })) } catch { /* ignore */ }
      }
      if (restored && source === 'db') {
        setQueue(state)
        setQueueRestored(true)
        // Idempotency: flag items already recorded as sent on ANY device
        // during the last 24h so a resumed batch never re-sends blindly.
        try {
          const keys = state.items.map((it) => it?.key).filter(Boolean)
          if (keys.length) {
            const since = new Date(Date.now() - 24 * 60 * 60 * 1000).toISOString()
            const { data: sent } = await import('../lib/supabaseClient')
              .then(({ supabase }) => supabase.from('whatsapp_send_log')
                .select('student_id')
                .in('student_id', keys)
                .eq('status', 'sent')
                .gte('created_at', since))
            if (alive && sent?.length) setQueueSentKeys(new Set(sent.map((r) => r.student_id)))
          }
        } catch { /* table missing / offline — queue still resumes fine */ }
      } else if (remote && remote.status !== 'completed' && !restored && !localRaw) {
        // Stale checkpoint with nothing resumable and no local copy → clean up.
        clearCheckpoint(teacherId, CK.MESSAGE_QUEUE)
      }
    })()
    return () => { alive = false }
  }, [teacherId])
  const clearQueueRestored = useCallback(() => setQueueRestored(false), [])

  const persistNav = useCallback((a, sp) => {
    try { localStorage.setItem(NAV_KEY(teacherId), JSON.stringify({ area: a, sessionParams: sp, savedAt: new Date().toISOString() })) } catch { /* ignore */ }
  }, [teacherId])

  const setArea = useCallback((a) => {
    setAreaState(a)
    if (a !== 'session') {
      setSessionParams(null)
      persistNav(a, null)
    }
    if (a !== 'exam') setExamParams(null)
  }, [persistNav])

  // Persist to localStorage WITH the real open flag: a reload while the modal
  // is up restores the exact position; a deliberate إيقاف keeps the batch so
  // the small resume chip can offer continuation (or full discard).
  const persistQueue = useCallback((next) => {
    setQueue(next)
    try {
      if (!teacherId) return
      const finished = next.index >= next.items.length
      if (finished || !next.items.length) localStorage.removeItem(QUEUE_KEY(teacherId))
      else localStorage.setItem(QUEUE_KEY(teacherId), JSON.stringify({ ...next, savedAt: new Date().toISOString() }))
    } catch { /* ignore */ }
    // Server checkpoint (best-effort): finished → clear; otherwise save so
    // any device can resume from the exact position.
    if (teacherId) {
      const finished = next.index >= next.items.length
      if (finished || !next.items.length) clearCheckpoint(teacherId, CK.MESSAGE_QUEUE)
      else saveCheckpoint(teacherId, CK.MESSAGE_QUEUE, { open: next.open, items: next.items, index: next.index, status: next.status }, { position: next.index })
    }
  }, [teacherId])

  const openSession = useCallback((params) => {
    setSessionParams(params)
    setAreaState('session')
    persistNav('session', params)
  }, [persistNav])

  const closeSession = useCallback(() => {
    setSessionParams(null)
    setAreaState('home')
    persistNav('home', null)
  }, [persistNav])

  // الامتحان المنفصل — نفس نمط فتح/قفل الحصة (localStorage persist للرجوع بعد reload)
  const openExam = useCallback((params) => {
    setExamParams(params)
    setAreaState('exam')
    try { localStorage.setItem(NAV_KEY(teacherId), JSON.stringify({ area: 'exam', examParams: params, savedAt: new Date().toISOString() })) } catch { /* ignore */ }
  }, [teacherId])

  const closeExam = useCallback(() => {
    setExamParams(null)
    setAreaState('home')
    persistNav('home', null)
  }, [persistNav])

  // الواجب التفاعلي — فتح/قفل بنفس عقد الامتحان المنفصل
  const openTask = useCallback((params) => {
    setTaskParams(params)
    setAreaState('task')
    try { localStorage.setItem(NAV_KEY(teacherId), JSON.stringify({ area: 'task', taskParams: params, savedAt: new Date().toISOString() })) } catch { /* ignore */ }
  }, [teacherId])

  const closeTask = useCallback(() => {
    setTaskParams(null)
    setAreaState('home')
    persistNav('home', null)
  }, [persistNav])

  // عودة لمركز الواجبات (تبويب «الواجبات» 44e) — بدل الرجوع للرئيسية
  const goHomeworkHub = useCallback(() => {
    setTaskParams(null)
    setAreaState('homework')
    persistNav('homework', null)
  }, [persistNav])

  // الامتحان الأونلاين — فتح/قفل بنفس عقد الواجب
  const openOnlineExam = useCallback((params) => {
    setOeParams(params)
    setAreaState('onlineExam')
    try { localStorage.setItem(NAV_KEY(teacherId), JSON.stringify({ area: 'onlineExam', oeParams: params, savedAt: new Date().toISOString() })) } catch { /* ignore */ }
  }, [teacherId])

  const closeOnlineExam = useCallback(() => {
    setOeParams(null)
    setAreaState('home')
    persistNav('home', null)
  }, [persistNav])

  // Name-click on a student row jumps straight to their history profile.
  // HistoryArea consumes the id once, then clears it (null = normal search view).
  const openStudentHistory = useCallback((studentId) => {
    setHistoryStudentId(studentId)
    setArea('history')
  }, [])

  const clearHistoryStudent = useCallback(() => setHistoryStudentId(null), [])

  const openInsights = useCallback(() => {
    setAreaState('settings')
    setSessionParams(null)
    persistNav('settings', null)
    setInsightsIntent((n) => n + 1)
  }, [persistNav])

  // SettingsArea consumes the intent after switching tabs, so a LATER normal
  // visit to الإعدادات always lands on the general tab (never auto-insights).
  const clearInsightsIntent = useCallback(() => setInsightsIntent(0), [])

  const askConfirm = useCallback((message, opts = {}) => new Promise((resolve) => {
    setConfirmState({ message, ...opts, resolve })
  }), [])

  // OWNER LIVE-REVIEW (item 8): every parent WhatsApp message carries that
  // student's OWN portal link. startQueue is the single choke point every
  // batch send flows through (session reports, weekly/exam studio, welcome,
  // custom messages, bulk flows), so the per-student link attachment lives
  // here: each recipient gets a link built from their own record, links are
  // never reused across recipients, and messages whose recipient mapping is
  // unresolved (no student row / token unavailable) send WITHOUT a link.
  // QR-link items already embed the secure link and pass through untouched.
  // The queue stays fully manual — nothing sends by itself (item 10).
  // ── OPEN QUESTION 2 (handover Part 1 §5) ─────────────────────────────────
  // Confirm before a batch leaves for parents? The approved renders show a
  // count-stating confirm strip; the alternative is sending straight away.
  // The owner has NOT chosen. This boolean is the whole decision, held at
  // the send call site (startQueue — the single choke point every batch
  // flows through). true = the count-stating askConfirm below; false =
  // straight through. Nothing here treats either answer as final, and the
  // per-message deliberate taps inside the queue are untouched.
  const CONFIRM_BEFORE_BATCH_SEND = true
  const startQueue = useCallback(async (items) => {
    try { localStorage.setItem('nokhba_used_notify_parents', '1') } catch { /* private mode */ }
    let enriched = Array.isArray(items) ? items : []
    if (CONFIRM_BEFORE_BATCH_SEND && enriched.length > 0) {
      const ok = await askConfirm(
        `هيبعت لأولياء أمور ${enriched.length} ${enriched.length === 1 ? 'طالب' : 'طالب'} — تأكيد؟`,
        { title: 'قبل الإرسال', confirmLabel: 'تأكيد' },
      )
      if (!ok) return
    }
    try {
      enriched = await attachPortalLinksToQueueItems(enriched)
    } catch { /* offline/token hiccup → send the messages as they were built */ }
    const next = { open: true, items: enriched, index: 0, status: enriched.map(() => 'pending') }
    persistQueue(next)
  }, [persistQueue])

  // OWNER RULE (absence-report fix): أي زرار بيطلع المستخدم بره التطبيق
  // (واتساب) ميتعاملش أبدًا كأنه «خلص» وميتحركش القائمة لوحدها. التنقل
  // بيحصل بأمر صريح بس («التالي»/«تخطي»/الشريط). لذلك القسم ده اتقسم
  // لأكشنات منفصلة بدل advanceQueue الواحد:
  //   markQueueSent  — علّم الطالب الحالي «تم الإرسال» + سجل سيرفر مرة واحدة،
  //                    من غير ما المؤشر يتحرك.
  //   skipQueueItem  — علّم «تم التخطي» + تقدّم للمؤشر التالي (إلا لو آخر واحد).
  //   moveQueue      — تنقل صافي (التالي/السابق) بلا لمس للحالة ولا للسجل.
  //   jumpQueueTo    — نقلة مباشرة (شريط الحالات / «مراجعة اللي لسه»).
  //   finishQueue    — قفل من شاشة الملخص: كله متعامل → امسح، لسه عناصر →
  //                    خليه قابل للاستكمال (نفس إيقاف).
  // السجل السيرفري بيتسجل قبل تغيير الحالة، ومن أول pending→sent/skipped
  // انتقال بس — الباتش المُستأنف عمره ما بيتسجل مرتين.
  const _applyQueue = useCallback((transform) => setQueue((prev) => {
    if (!prev || !Array.isArray(prev.items) || !prev.items.length) return prev
    const next = transform(prev)
    if (!next || next === prev) return prev
    try {
      if (teacherId) {
        localStorage.setItem(QUEUE_KEY(teacherId), JSON.stringify({ ...next, savedAt: new Date().toISOString() }))
      }
    } catch { /* ignore */ }
    if (teacherId) {
      saveCheckpoint(teacherId, CK.MESSAGE_QUEUE, { open: next.open, items: next.items, index: next.index, status: next.status }, { position: next.index })
    }
    return next
  }), [teacherId])

  const markQueueSent = useCallback(() => {
    const cur = queue
    const curItem = Array.isArray(cur?.items) ? cur.items[cur.index] : null
    if (curItem && (cur?.status?.[cur.index] ?? 'pending') === 'pending') {
      logQueueAdvance(teacherId, curItem, 'sent')
    }
    _applyQueue((prev) => {
      const status = [...(prev.status || [])]
      if (status[prev.index] === 'pending') status[prev.index] = 'sent'
      return { ...prev, status }
    })
  }, [teacherId, queue, _applyQueue])

  const skipQueueItem = useCallback(() => {
    const cur = queue
    const curItem = Array.isArray(cur?.items) ? cur.items[cur.index] : null
    if (curItem && (cur?.status?.[cur.index] ?? 'pending') === 'pending') {
      logQueueAdvance(teacherId, curItem, 'skipped')
    }
    _applyQueue((prev) => {
      const status = [...(prev.status || [])]
      if (status[prev.index] === 'pending') status[prev.index] = 'skipped'
      // تخطي = قرار صريح بالانتقال: تقدّم للمؤشر التالي إلا لو ده آخر عنصر
      // (قائمة الملخص بتفتح من المودال نفسه — المؤشر عمره ما يعدي الآخر).
      const atEnd = prev.index + 1 >= prev.items.length
      return { ...prev, status, index: atEnd ? prev.index : prev.index + 1 }
    })
  }, [teacherId, queue, _applyQueue])

  const moveQueue = useCallback((delta) => {
    _applyQueue((prev) => {
      const max = prev.items.length - 1
      const index = Math.min(max, Math.max(0, prev.index + (Number(delta) || 0)))
      if (index === prev.index) return null // no-op → keep prev untouched
      return { ...prev, index }
    })
  }, [_applyQueue])

  const jumpQueueTo = useCallback((target) => {
    _applyQueue((prev) => {
      const index = Math.min(prev.items.length - 1, Math.max(0, Number(target) | 0))
      if (index === prev.index) return null
      return { ...prev, index }
    })
  }, [_applyQueue])

  const finishQueue = useCallback(() => setQueue((prev) => {
    const allHandled = (prev?.status || []).length > 0 && (prev.status || []).every((s) => s && s !== 'pending')
    const pastEnd = !Array.isArray(prev?.items) || prev.index >= prev.items.length
    // Batch fully handled (or already past end) → it's DONE: clear local copy
    // AND checkpoint so no stray resume chip shows «0 متبقي». Anything left
    // pending → behave like إيقاف: keep it resumable from the chip.
    if (allHandled || pastEnd) {
      try { if (teacherId) localStorage.removeItem(QUEUE_KEY(teacherId)) } catch { /* ignore */ }
      clearCheckpoint(teacherId, CK.MESSAGE_QUEUE)
      return { open: false, items: [], index: 0, status: [] }
    }
    const next = { ...prev, open: false }
    try {
      if (teacherId) {
        localStorage.setItem(QUEUE_KEY(teacherId), JSON.stringify({ ...next, savedAt: new Date().toISOString() }))
      }
    } catch { /* ignore */ }
    if (teacherId) {
      saveCheckpoint(teacherId, CK.MESSAGE_QUEUE, { open: false, items: prev.items, index: prev.index, status: prev.status }, { position: prev.index })
    }
    return next
  }), [teacherId])

  // إيقاف keeps the remaining batch recoverable via the resume chip.
  const closeQueue = useCallback(() => setQueue((prev) => {
    const next = { ...prev, open: false }
    try {
      if (teacherId && prev.index < prev.items.length) {
        localStorage.setItem(QUEUE_KEY(teacherId), JSON.stringify({ ...next, savedAt: new Date().toISOString() }))
      }
    } catch { /* ignore */ }
    // Checkpoint stays ALIVE on pause (open:false) — never delete progress.
    if (teacherId && prev.index < prev.items.length) {
      saveCheckpoint(teacherId, CK.MESSAGE_QUEUE, { open: false, items: prev.items, index: prev.index, status: prev.status }, { position: prev.index })
    }
    return next
  }), [teacherId])

  // Reopen a paused/failed batch at the exact position it stopped.
  const reopenQueue = useCallback(() => setQueue((prev) => {
    const next = prev.index < prev.items.length ? { ...prev, open: true } : prev
    if (teacherId && next.index < next.items.length) {
      saveCheckpoint(teacherId, CK.MESSAGE_QUEUE, { open: next.open, items: next.items, index: next.index, status: next.status }, { position: next.index })
    }
    return next
  }), [teacherId])

  // Discard the remaining batch entirely (✕ on the resume chip) — the ONE
  // explicit user cancel: local copy AND server checkpoint both go away.
  // Logging out / session expiry NEVER reaches this path.
  const discardQueue = useCallback(() => {
    setQueue({ open: false, items: [], index: 0, status: [] })
    try { if (teacherId) localStorage.removeItem(QUEUE_KEY(teacherId)) } catch { /* ignore */ }
    clearCheckpoint(teacherId, CK.MESSAGE_QUEUE)
  }, [teacherId])

  // Per-item message EDIT (owner request: "نقدر نعدل أسطر عليه" — direct line
  // edits on each generated report before it goes out). Mutates the queue
  // item and re-persists so an edit survives the mid-batch reload.
  const updateQueueItemMessage = useCallback((index, text) => {
    setQueue((prev) => {
      if (!prev || !Array.isArray(prev.items) || !prev.items[index]) return prev
      const items = prev.items.map((it, i) => (i === index ? { ...it, message: text } : it))
      const next = { ...prev, items }
      try {
        if (teacherId && next.index < next.items.length) {
          localStorage.setItem(QUEUE_KEY(teacherId), JSON.stringify({ ...next, savedAt: new Date().toISOString() }))
        }
      } catch { /* ignore */ }
      // Edited messages persist to the checkpoint too (survives reload).
      if (teacherId && next.index < next.items.length) {
        saveCheckpoint(teacherId, CK.MESSAGE_QUEUE, { open: next.open, items: next.items, index: next.index, status: next.status }, { position: next.index })
      }
      return next
    })
  }, [teacherId])

  const value = useMemo(() => ({
    area, setArea, sessionParams, openSession, closeSession, askConfirm,
    examParams, openExam, closeExam,
    taskParams, openTask, closeTask, goHomeworkHub,
    oeParams, openOnlineExam, closeOnlineExam,
    queue, startQueue, markQueueSent, skipQueueItem, moveQueue, jumpQueueTo, finishQueue, closeQueue, reopenQueue, discardQueue, updateQueueItemMessage,
    queueRestored, clearQueueRestored, queueSentKeys,
    historyStudentId, openStudentHistory, clearHistoryStudent,
    historyOpen, setHistoryOpen,
    insightsIntent, openInsights, clearInsightsIntent,
    tourActive, setTourActive,
  }), [area, setArea, sessionParams, openSession, closeSession, askConfirm, examParams, openExam, closeExam, taskParams, openTask, closeTask, goHomeworkHub, oeParams, openOnlineExam, closeOnlineExam, queue, startQueue, markQueueSent, skipQueueItem, moveQueue, jumpQueueTo, finishQueue, closeQueue, reopenQueue, discardQueue, updateQueueItemMessage, queueRestored, clearQueueRestored, queueSentKeys, historyStudentId, openStudentHistory, clearHistoryStudent, historyOpen, insightsIntent, openInsights, clearInsightsIntent, tourActive])

  return (
    <UIContext.Provider value={value}>
      {children}
      {confirmState && (
        <ConfirmHost state={confirmState} onDone={(ok) => { confirmState.resolve(ok); setConfirmState(null) }} />
      )}
    </UIContext.Provider>
  )
}

function ConfirmHost({ state, onDone }) {
  const danger = Boolean(state.danger)
  return (
    <div className="fixed inset-0 z-[90] flex items-center justify-center bg-black/50 p-4" role="dialog" aria-modal="true" onClick={() => onDone(false)}>
      <div className="glass-card w-full max-w-md p-5 animate-slide-up" onClick={(e) => e.stopPropagation()}>
        <h3 className="text-base font-extrabold mb-2" style={{ color: danger ? 'var(--danger-strong)' : 'var(--fg)' }}>{state.title || 'تأكيد'}</h3>
        <p className="text-sm leading-7 text-fg-muted mb-5">{state.message}</p>
        <div className="flex gap-2 justify-start">
          <button
            className={danger ? 'btn-danger action-button !min-h-[3rem]' : 'btn-navy action-button !min-h-[3rem]'}
            onClick={() => onDone(true)}
          >
            {state.confirmLabel || 'تأكيد'}
          </button>
          <button className="btn-ghost action-button !min-h-[3rem]" onClick={() => onDone(false)}>
            {state.cancelLabel || 'إلغاء'}
          </button>
        </div>
      </div>
    </div>
  )
}

export function useUI() {
  const ctx = useContext(UIContext)
  if (!ctx) throw new Error('useUI must be used inside UIProvider')
  return ctx
}
