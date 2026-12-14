import { useEffect, useMemo, useState, useCallback, useRef, createContext, useContext } from 'react'
import { supabase } from '../lib/supabaseClient'
import { useAuth } from '../context/AuthContext'
import { useSettings } from '../context/SettingsContext'
import { useLanguage } from '../context/LanguageContext'
import { useToast } from '../context/ToastContext'
import useOfflineSync from '../hooks/useOfflineSync'
import { pushAction, undoLast, redoLast, undoById, getRedoCount } from '../lib/undoManager'
import { addToQueue, syncQueue } from '../lib/offlineQueue'
import { pingPortalRefresh, disposeOtherPortalRefreshSenders } from '../lib/portalRealtime'
import { generateStudentCode, checkAcademicWarning, normalizeGradeScale, studentAllGroups, studentInGroup, resolveContactPhone } from '../lib/helpers'
import { autoCloseDeadlineFor } from '../lib/sessionWindow'
import { markRender } from '../lib/devPerf'

// ═══════════════════════════════════════════════════════════════════════════
// WorkspaceStore — the single server-state layer of the new pipeline UI.
//
// SERVER STATE lives here (students, lesson_sessions, attendance_records,
// exam_scores, behavior_logs, broadcasts + realtime sync).
// UI STATE (active area, open pipeline tab, unsaved drafts) stays in the
// components that own it — the two are never mixed.
//
// All write paths are ported 1:1 from the battle-tested legacy Dashboard:
// same RPCs, same points math, same notification writes, same undo/redo
// closures, same offline queue semantics.
// ═══════════════════════════════════════════════════════════════════════════

const Ctx = createContext(null)
const MetaCtx = createContext(null)

export function useWorkspace() {
  const ctx = useContext(Ctx)
  if (!ctx) throw new Error('useWorkspace must be used inside WorkspaceProvider')
  return ctx
}

// PERF (performance round): save-feedback state (saving/saved flashes, undo
// snackbar) used to live in the same context as server data, so EVERY save
// flash re-rendered the entire authed tree — 2 extra full-tree renders per
// tap on top of the data change. It now lives in a separate context that
// only the small indicator components consume.
export function useWorkspaceMeta() {
  const ctx = useContext(MetaCtx)
  if (!ctx) throw new Error('useWorkspaceMeta must be used inside WorkspaceProvider')
  return ctx
}

export const normalizeArabicSearch = (value) => String(value || '').toLowerCase()
  .replace(/[أإآ]/g, 'ا').replace(/ى/g, 'ي').replace(/ة/g, 'ه')
  .replace(/ؤ/g, 'و').replace(/ئ/g, 'ي').replace(/\s+/g, ' ').trim()

const todayISO = () => new Date().toISOString().slice(0, 10)

// OWNER RULE (2026-12): أي عملية على السيرفر لازم يكون ليها سقف زمني —
// شبكة بطيئة/معلّقة ميتخلّيش زرار يفضل عالق للأبد. Promise.race مع مؤقت:
// عند الانتهاء الطبيعي المؤقت يتنضف، وعند تجاوز الحد يرجع خطأ واضح
// (isTimeout) فالواجهة ترجع الزرار شغال والرسالة بتوضّح السبب.
const withTimeout = (promise, ms, label = 'انتهت المدة بدون استجابة من السيرفر') =>
  new Promise((resolve, reject) => {
    const t = setTimeout(() => reject(Object.assign(new Error(label), { isTimeout: true })), ms)
    Promise.resolve(promise).then(
      (v) => { clearTimeout(t); resolve(v) },
      (e) => { clearTimeout(t); reject(e) },
    )
  })

// سقف زمني لكتابة الحضور الواحدة (تحديث الطالب + RPC الحصة). قيمة سخية
// تتحمّل شبكة ضعيفة لكنها تمنع التعليق اللانهائي — بعدها الرجوع التلقائي
// للحالة السابقة شغال ورسالة الخطأ بتظهر.
const ATT_WRITE_TIMEOUT_MS = 15000

// Task 65 (معادين للحصة): الحصة تنتمي لليوم إما بمعادها الأساسي أو بأحد
// المواعيد الإضافية — نفس الدرس بيتلقى في أكثر من موعد والحضور مشترك.
const lessonCoversDay = (lesson, day) => !!lesson && !!day && (lesson.session_date === day
  || (Array.isArray(lesson.extra_dates) && lesson.extra_dates.includes(day)))

export function WorkspaceProvider({ children }) {
  markRender('WorkspaceProvider')
  const { effectiveTeacherId } = useAuth()
  const { settings, updateSettings, refresh: refreshSettings } = useSettings()
  const { isArabic, t } = useLanguage()
  const { showToast } = useToast()

  // ── server state ──────────────────────────────────────────────────────────
  const [loading, setLoading] = useState(true)
  const [students, setStudents] = useState([])
  const [examScoresByStudent, setExamScoresByStudent] = useState({})
  const [todayLogsByStudent, setTodayLogsByStudent] = useState({})
  const [lessonSessions, setLessonSessions] = useState([])
  const [allAttendance, setAllAttendance] = useState([]) // recent records (streaks + history)
  const [absenceStreaks, setAbsenceStreaks] = useState({})
  const [todayGroups, setTodayGroups] = useState([])
  // Task 66 (مجموعة بمعادين): كل صفوف الجدول الأسبوعي للمعلم — المجموعة
  // الواحدة قد يكون لها أكثر من موعد (أيام مختلفة). المزامنة عبر نفس
  // refreshTodayGroups (realtime على group_schedule يعيد استدعاءها).
  const [groupSchedule, setGroupSchedule] = useState([])
  const [broadcasts, setBroadcasts] = useState([])
  const [examsList, setExamsList] = useState([])
  // الامتحانات المنفصلة (خارج نظام الحصص): exam = امتحان بتاريخ وسلم تقديرات،
  // score = صف لكل طالب امتحن (امتحن = حضر — لا حضور ولا ربط بحصة)
  const [standaloneExams, setStandaloneExams] = useState([])
  const [standaloneExamScores, setStandaloneExamScores] = useState([])
  // سجل تدقيق الامتحانات المنفصلة (056) + الواجبات التفاعلية (أسئلة اختيار إجابة)
  const [standaloneExamAudit, setStandaloneExamAudit] = useState([])
  const [homeworkTasks, setHomeworkTasks] = useState([])
  const [homeworkSubmissions, setHomeworkSubmissions] = useState([])
  // الامتحانات الأونلاين (057): مؤقت سيرفر-آثوريتيف + محاولة واحدة لكل طالب
  const [onlineExams, setOnlineExams] = useState([])
  const [onlineExamAttempts, setOnlineExamAttempts] = useState([])

  // ── session-scoped server state (shared across pipeline tabs) ─────────────
  const [activeLessonId, setActiveLessonId] = useState('')
  const [lessonAttendanceByStudent, setLessonAttendanceByStudent] = useState({})

  // ── save/feedback state ───────────────────────────────────────────────────
  const [savingIds, setSavingIds] = useState(new Set())
  const [savedIds, setSavedIds] = useState(new Set())
  const [isSaving, setIsSaving] = useState(false)
  const [saveStatus, setSaveStatus] = useState('idle')
  const [lastSavedAt, setLastSavedAt] = useState(null)
  const [undoSnackbar, setUndoSnackbar] = useState({ visible: false, message: '' })
  const [canRedoState, setCanRedoState] = useState(false)
  // FIX (offline banner stuck): isOnline was dropped from the context value
  // when the memoization refactor landed — AppShell read ws.isOnline ===
  // undefined → OfflineBanner treated undefined as offline and showed the
  // "أنت غير متصل" banner on EVERY load regardless of real connectivity.
  // isOnline now flows through Ctx; the queue pending/syncing go through
  // MetaCtx (UI-only) so the amber pending state works again too.
  const { isOnline, pending: queuePending, syncing: queueSyncing } = useOfflineSync(supabase, showToast)

  // PERF (performance round): refs mirroring the latest render's state, so
  // every action below can read live state WITHOUT being recreated. This
  // lets the context value be useMemo'd on data deps only — consumers no
  // longer re-render unless server data actually changed. Reading
  // ref.current inside an action is semantically identical to reading the
  // render-scoped variable (refs are synced during every render).
  const studentsRef = useRef(students); studentsRef.current = students
  const lessonSessionsRef = useRef(lessonSessions); lessonSessionsRef.current = lessonSessions
  const groupScheduleRef = useRef(groupSchedule); groupScheduleRef.current = groupSchedule
  const allAttendanceRef = useRef(allAttendance); allAttendanceRef.current = allAttendance
  const lessonAttendanceRef = useRef(lessonAttendanceByStudent); lessonAttendanceRef.current = lessonAttendanceByStudent
  const savingIdsRef = useRef(savingIds); savingIdsRef.current = savingIds
  const settingsRef = useRef(settings); settingsRef.current = settings
  const isOnlineRef = useRef(isOnline); isOnlineRef.current = isOnline
  const isArabicRef = useRef(isArabic); isArabicRef.current = isArabic
  const isSavingRef = useRef(isSaving); isSavingRef.current = isSaving

  // Multi-group enrollment — enabled only when the students.extra_groups
  // column exists in the database (migration 064). The probe is one cheap
  // head request; a missing column → PostgREST 400 → single-group UI exactly
  // as before, so this build deploys safely ahead of the DB change.
  const [multiGroupEnabled, setMultiGroupEnabled] = useState(false)
  const multiGroupRef = useRef(false); multiGroupRef.current = multiGroupEnabled
  useEffect(() => {
    let alive = true
    ;(async () => {
      try {
        const { error } = await supabase.from('students').select('extra_groups', { head: true })
        if (alive) setMultiGroupEnabled(!error)
      } catch { if (alive) setMultiGroupEnabled(false) }
    })()
    return () => { alive = false }
  }, [])

  // Migration 068 probes — same deploy-safe pattern as multiGroup above:
  // one cheap head request each. Missing column/table → PostgREST 400 →
  // the UI falls back to the exact pre-068 behavior, so this build deploys
  // safely BEFORE the DB change is applied (and lights up after it runs).
  const [parentPhoneEnabled, setParentPhoneEnabled] = useState(false)
  const parentPhoneRef = useRef(false); parentPhoneRef.current = parentPhoneEnabled
  const [callQueueEnabled, setCallQueueEnabled] = useState(false)
  const callQueueRef = useRef(false); callQueueRef.current = callQueueEnabled
  useEffect(() => {
    let alive = true
    ;(async () => {
      try {
        const [pp, cq] = await Promise.all([
          supabase.from('students').select('parent_phone', { head: true }),
          supabase.from('call_queue').select('id', { head: true }),
        ])
        if (alive) {
          setParentPhoneEnabled(!pp.error)
          setCallQueueEnabled(!cq.error)
        }
      } catch { if (alive) { setParentPhoneEnabled(false); setCallQueueEnabled(false) } }
    })()
    return () => { alive = false }
  }, [])
  const teacherIdRef = useRef(effectiveTeacherId); teacherIdRef.current = effectiveTeacherId
  const updateSettingsRef = useRef(updateSettings); updateSettingsRef.current = updateSettings
  const tRef = useRef(t); tRef.current = t
  const examsListRef = useRef(examsList); examsListRef.current = examsList
  const examScoresByStudentRef = useRef(examScoresByStudent); examScoresByStudentRef.current = examScoresByStudent
  const standaloneExamsRef = useRef(standaloneExams); standaloneExamsRef.current = standaloneExams
  const standaloneExamScoresRef = useRef(standaloneExamScores); standaloneExamScoresRef.current = standaloneExamScores
  const homeworkTasksRef = useRef(homeworkTasks); homeworkTasksRef.current = homeworkTasks
  const homeworkSubmissionsRef = useRef(homeworkSubmissions); homeworkSubmissionsRef.current = homeworkSubmissions
  const onlineExamsRef = useRef(onlineExams); onlineExamsRef.current = onlineExams
  const onlineExamAttemptsRef = useRef(onlineExamAttempts); onlineExamAttemptsRef.current = onlineExamAttempts

  // ════════════════════ AUTO-ARCHIVE (Task 42 — أرشفة الغايبين) ════════════════════
  // "خلي النظام نفسه يشوف مين غايب عن آخر حصتين ويأرشفه — مش بس يبدأ من
  //  الحصص الجاية". القاعدة: آخر حصتين «اتعملت» للمجموعة (مكتملة أو تاريخها
  //  فات — الحصص الجاية لا تُحسب أبدًا) — الطالب المعلّم «غائب» في الاتنين
  //  بيترشح تلقائيًا للأرشفة. يختفي من القوائم النشطة (حضور، درجات، تقارير)
  //  وسجله كله محفوظ، والاسترجاع بضغطة واحدة.
  //  بيشتغل رجعيًا بطبيعته: أول تشغيل بعد الترحيل بيفحص الحصص اللي فاتت
  //  فعلًا — فمش محتاج backfill ولا بداية من النهارده.
  //  حماية ضد الحلقة المفرغة (الأرشفة «بتاكل الأدلة»): auto_archive_marker —
  //  نفس الحصتين اللي خلّت الطالب يتأرشف (أو اترجع) ما تترشحش تاني؛ القاعدة
  //  تنظر لحصتين جداد اتحملتا بعد الـ marker بس.
  //  ولو أعمدة الترحيل 053 مش موجودة (حساب قديم قبل الترحيل) المحرك
  //  بيتعطل بصمت بدل ما يزعج بأخطاء.
  //  ملاحظة الترتيب: الكتلة دي قبل loadAll عشان يستخدمها في deps (TDZ).
  const autoArchiveCtlRef = useRef({ busy: false, disabled: false })

  // ── NON-BLOCKING RESTORE (owner spec «الطالب المؤرشف», 2026-12) ──────────
  // «استرجاع» عملية غير حاجزة: كل id بيتعلّم busy لحد ما طلبه يخلص (أو
  // يسقط بالـ timeout) — الزرار بيعرض «جاري الاسترجاع…» والواجهة مبتتعلقش،
  // الضغط المكرر على نفس الطالب بيتجاهل بأمان، والفشل بيرجع الزرار شغال
  // والطالب يفضل مكانه مع رسالة واضحة. restoreBusyIds معروض للواجهة.
  const [restoreBusyIds, setRestoreBusyIds] = useState(() => new Set())
  const restoreBusyRef = useRef(restoreBusyIds); restoreBusyRef.current = restoreBusyIds
  const markRestoreBusy = useCallback((ids, on) => {
    setRestoreBusyIds((prev) => {
      const n = new Set(prev)
      for (const id of ids) { if (on) n.add(id); else n.delete(id) }
      return n
    })
  }, [])

  // استرجاع طالب/طلاب مؤرشفين — marker يتحدث لـ الآن فالأدلة القديمة
  // (الحصتين اللي فاتوا) تتاكل ومفيش إعادة أرشفة غير بحصتين جديدتين بعدها.
  const RESTORE_TIMEOUT_MS = 12000
  const restoreStudents = useCallback(async (ids, opts = {}) => {
    const clean = (ids || []).filter(Boolean)
    if (!clean.length) return { ok: 0 }
    // اللي لسه busy (طلب تاني شغال عليه) بيتتجاهل — الضغط المزدوج عمره ما
    // يطلّق طلبين على نفس الطالب. «استرجاع الكل» بيمرر اللي مش busy بس.
    const todo = clean.filter((id) => !restoreBusyRef.current.has(id))
    if (!todo.length) return { ok: 0, busy: true }
    markRestoreBusy(todo, true)
    try {
      const now = new Date().toISOString()
      // دفعات زي الأرشفة — .in() بعشرات/مئات الـ ids ممكن يكسر طول الـ URL
      // كل دفعة ليها timeout — شبكة معلّقة مبتعلقش الزرار للأبد.
      const BATCH = 100
      let lastError = null
      for (let i = 0; i < todo.length; i += BATCH) {
        try {
          const { error } = await withTimeout(
            supabase.from('students')
              .update({ archived: false, archived_at: null, archived_reason: null, auto_archive_marker: now })
              .in('id', todo.slice(i, i + BATCH)),
            RESTORE_TIMEOUT_MS,
          )
          if (error) { lastError = error; break }
        } catch (e) { lastError = e; break }
      }
      if (lastError) {
        if (!opts?.silent) showToast(isArabicRef.current
          ? (lastError?.isTimeout
            ? 'الاسترجاع أخد وقت أطول من المعتاد — تأكد من الاتصال وجرّب تاني.'
            : 'تعذر الاسترجاع — حاول تاني.')
          : 'Restore failed — try again.', 'error')
        return { ok: 0, error: lastError }
      }
      const idSet = new Set(todo)
      setStudents((prev) => prev.map((row) => (idSet.has(row.id)
        ? { ...row, archived: false, archived_at: null, archived_reason: null, auto_archive_marker: now }
        : row)))
      if (!opts?.silent) {
        const restored = studentsRef.current.filter((s) => todo.includes(s.id))
        const label = restored.length > 1 ? `${restored.length} طلاب` : (restored[0]?.name || 'الطالب')
        showToast(isArabicRef.current
          ? `تم استرجاع ${label} — الأرشفة التلقائية مش هتشيله تاني غير بغيابين في حصتين جداد.`
          : `${label} restored — auto-archive needs 2 fresh absences to apply again.`, 'success')
      }
      return { ok: todo.length }
    } finally {
      // الزرار بيرجع شغال في كل الحالات — نجاح، فشل، أو timeout.
      markRestoreBusy(todo, false)
    }
  }, [showToast, markRestoreBusy])

  // المحرك نفسه — snapshot اختياري (loadAll يمرر الداتا الطازة مباشرة
  // بدل ما يستنى setState). يقرأ refs في وضع التشغيل العادي.
  const runAutoArchiveCheck = useCallback(async (snapshot = {}) => {
    const ctl = autoArchiveCtlRef.current
    if (ctl.busy || ctl.disabled) return
    const all = snapshot.students || studentsRef.current || []
    const sessions = snapshot.sessions || lessonSessionsRef.current || []
    const attendance = snapshot.attendance || allAttendanceRef.current || []
    if (!all.length || !sessions.length) return
    // تاريخ محلي (مش UTC): قواعد «فات تاريخه» لازم تتحسب بتوقيت القاهرة —
    // بعد منتصف الليل بيغير UTC التاريخ ويصنّف حصص الأمبارح غلط.
    const _now = new Date()
    const today = `${_now.getFullYear()}-${String(_now.getMonth() + 1).padStart(2, '0')}-${String(_now.getDate()).padStart(2, '0')}`

    // 1) آخر حصتين «اتعملت» لكل مجموعة — مكتملة أو تاريخها فات.
    //    حصة النهارده لسه مفتوحة = مش محسوبة (المدرس ممكن يعدّل لحد ما ينهيها).
    const heldByGroup = new Map()
    for (const l of sessions) {
      if (!l?.group_name) continue
      const held = l.status === 'completed' || (l.session_date && l.session_date < today)
      if (!held) continue
      if (!heldByGroup.has(l.group_name)) heldByGroup.set(l.group_name, [])
      heldByGroup.get(l.group_name).push(l)
    }
    const last2ByGroup = new Map()
    for (const [group, list] of heldByGroup) {
      if (list.length < 2) continue
      const sorted = [...list].sort((a, b) => String(b.session_date || '').localeCompare(String(a.session_date || '')))
      last2ByGroup.set(group, sorted.slice(0, 2))
    }

    // 2) فهرس حضور الطالب لكل حصة — آخر رصد هو اللي يتحسب. الـ allAttendance
    //    مرتب نازل بالأحدث وفيه صفوف قديمة+جديدة لنفس (طالب، حصة) بعد تغيير
    //    الرصد — فبنختار الأحدث recorded_at صراحةً بدل الاعتماد على ترتيب الحلقة.
    const attByStudent = new Map()
    for (const r of attendance) {
      if (!r?.student_id || !r?.lesson_session_id) continue
      if (!attByStudent.has(r.student_id)) attByStudent.set(r.student_id, new Map())
      const m = attByStudent.get(r.student_id)
      const cur = m.get(r.lesson_session_id)
      if (!cur || String(r.recorded_at || '') > String(cur.recorded_at || '')) m.set(r.lesson_session_id, r)
    }

    // 3) الترشيح: غائب صراحةً في الحصتين الاتنين
    const candidates = []
    for (const s of all) {
      if (s.archived || !s.group_name) continue
      const pair = last2ByGroup.get(s.group_name)
      if (!pair) continue
      const recs = attByStudent.get(s.id)
      if (!recs) continue
      if (!pair.every((l) => recs.get(l.id)?.status === 'غائب')) continue
      // الأرشفة «بتاكل الأدلة»: بعد آخر أرشفة/استرجاع (auto_archive_marker)
      // نفس الحصتين القديمة ما تترشحش تاني — لازم حصتين اتحملتا بعد الـ marker.
      // (بدلها كان الحضور بعد الاسترجاع يعيد تسليح القاعدة ويأرشف الطالب
      //  الراجع فورًا رغم إنه حاضر في الشاشة — باغ لوجيكي حقيقي اتصلح هنا).
      if (s.auto_archive_marker) {
        const markerDay = String(s.auto_archive_marker).slice(0, 10)
        if (pair.every((l) => String(l.session_date || '') < markerDay)) continue
      }
      candidates.push(s)
    }
    if (!candidates.length) return

    ctl.busy = true
    const now = new Date().toISOString()
    const reason = 'غياب عن آخر حصتين للمجموعة (أرشفة تلقائية)'
    // تحديث مجمع على دفعات (ممكن تكون مئات الصفوف في أول تشغيل رجعي —
    // 958 صف في داتا الاختبار!) بدل صف-لكل-طلب: أسرع بكثير وأقل ضغط على الشبكة.
    const ids = candidates.map((s) => s.id)
    const BATCH = 100
    let batchError = null
    for (let i = 0; i < ids.length; i += BATCH) {
      const { error } = await supabase.from('students').update({
        archived: true, archived_at: now, archived_reason: reason, auto_archive_marker: now,
      }).in('id', ids.slice(i, i + BATCH))
      if (error) { batchError = error; break }
    }
    let archivedNow = []
    if (batchError) {
      // أعمدة الترحيل ناقصة على الحساب ده → عطّل المحرك هدوءًا (مفيش سبام أخطاء)
      if (/archived|auto_archive|column|PGRST204|42703/i.test(batchError.message || '')) ctl.disabled = true
      else showToast(isArabicRef.current ? 'تعذر حفظ الأرشفة التلقائية — هتحاول تاني لاحقًا.' : 'Auto-archive save failed — will retry later.', 'error')
    } else {
      archivedNow = candidates
    }
    if (archivedNow.length) {
      const idSet = new Set(ids)
      setStudents((prev) => prev.map((row) => (idSet.has(row.id)
        ? { ...row, archived: true, archived_at: now, archived_reason: reason, auto_archive_marker: now }
        : row)))
      // التوست ما يطبعش مئات الأسماء — أول 3 وباقي العدد
      const shown = archivedNow.slice(0, 3).map((s) => s.name).join('، ')
      const rest = archivedNow.length - 3
      const names = rest > 0 ? `${shown} و${rest} ${isArabicRef.current ? 'طالب تانيين' : 'more'}` : shown
      showToast(
        isArabicRef.current
          ? `تم أرشفة ${names} تلقائيًا — غايب عن آخر حصتين للمجموعة. بيقدروا يترجعوا من تبويب «المؤرشفين» في صفحة الطلاب أو شريط «المؤرشفون» في شاشة الحصة.`
          : `Auto-archived (absent from the group's last 2 lectures): ${names}. Restore from the Students page.`,
        'info', 12000,
        {
          label: isArabicRef.current ? '↩ استرجاع الكل' : '↩ Restore all',
          onClick: () => { restoreStudents(archivedNow.map((s) => s.id), { silent: true }) },
        },
      )
    }
    ctl.busy = false
  }, [showToast, restoreStudents])

  // مشغّل مؤجل: أي تغيير في الحضور/الحصص/الطلاب (حتى من realtime) يعيد
  // التقييم — وده اللي بيخلي الأرشفة تشتغل لحظة إنهاء حصة، مش بس عند التحديث.
  const autoArchiveTimerRef = useRef(null)
  useEffect(() => {
    if (loading) return
    if (autoArchiveTimerRef.current) clearTimeout(autoArchiveTimerRef.current)
    autoArchiveTimerRef.current = setTimeout(() => { runAutoArchiveCheck() }, 1500)
    return () => { if (autoArchiveTimerRef.current) clearTimeout(autoArchiveTimerRef.current) }
  }, [allAttendance, lessonSessions, students, loading, runAutoArchiveCheck])
  useEffect(() => () => { if (autoArchiveTimerRef.current) clearTimeout(autoArchiveTimerRef.current) }, [])

  const flashSaved = useCallback((id) => {
    setSavedIds((p) => new Set([...p, id]))
    setTimeout(() => setSavedIds((p) => { const n = new Set(p); n.delete(id); return n }), 1200)
  }, [])

  const refreshUndo = useCallback(() => setUndoSnackbar((s) => ({ ...s })), [])
  useEffect(() => { setCanRedoState(getRedoCount() > 0) }, [undoSnackbar])

  // ══════════════════════════ DATA LOADING ═══════════════════════════════════
  const loadAll = useCallback(async () => {
    setLoading(true)
    try {
      const todayStart = new Date(); todayStart.setHours(0, 0, 0, 0)
      const tid = effectiveTeacherId
      const empty = Promise.resolve({ data: [] })
      const [stR, scoresR, logsR, attendanceR, lessonSessionsR, examsR, saExamsR, saScoresR, saAuditR, hwTasksR, hwSubsR, oeR, oaR] = await Promise.all(tid ? [
        supabase.from('students').select('*').eq('teacher_id', tid).order('created_at'),
        supabase.from('exam_scores').select('*, exams(title, max_score_per_section)').eq('teacher_id', tid).order('created_at').limit(4000),
        supabase.from('behavior_logs').select('*').eq('teacher_id', tid).gte('created_at', todayStart.toISOString()).order('created_at'),
        // PERF + FIX: attendance_date is required by the Analytics 30/90-day
        // filters (InsightsReport advanced tools) — it used to be missing from this select,
        // which silently made every period-filtered attendance percentage
        // null. Selecting it costs nothing.
        supabase.from('attendance_records').select('student_id, status, recorded_at, lesson_session_id, homework_status, attendance_date').eq('teacher_id', tid).order('recorded_at', { ascending: false }).limit(5000),
        supabase.from('lesson_sessions').select('*').eq('teacher_id', tid).order('session_date', { ascending: false }).order('started_at', { ascending: false }).limit(300),
        supabase.from('exams').select('*').eq('teacher_id', tid).order('created_at', { ascending: false }).limit(200),
        supabase.from('standalone_exams').select('*').eq('teacher_id', tid).order('created_at', { ascending: false }).limit(200),
        supabase.from('standalone_exam_scores').select('*').eq('teacher_id', tid).order('created_at').limit(2000),
        supabase.from('standalone_exam_audit_logs').select('*').eq('teacher_id', tid).order('created_at', { ascending: false }).limit(150),
        supabase.from('homework_tasks').select('*').eq('teacher_id', tid).order('created_at', { ascending: false }).limit(200),
        supabase.from('homework_submissions').select('*').eq('teacher_id', tid).order('submitted_at', { ascending: false }).limit(800),
        supabase.from('online_exams').select('*').eq('teacher_id', tid).order('created_at', { ascending: false }).limit(200),
        supabase.from('online_exam_attempts').select('*').eq('teacher_id', tid).order('started_at', { ascending: false }).limit(1000),
      ] : [empty, empty, empty, empty, empty, empty, empty, empty, empty, empty, empty, empty, empty])
      const st = stR.data ?? []
      setStudents(st)
      const attendance = attendanceR.data ?? []
      setAllAttendance(attendance)
      const byStudent = {}
      attendance.forEach((r) => { (byStudent[r.student_id] ||= []).push(r) })
      const streaks = {}
      Object.entries(byStudent).forEach(([sid, records]) => {
        let streak = 0
        for (const r of records) { if (r.status === 'غائب') streak++; else break }
        if (streak >= 3) streaks[sid] = streak
      })
      setAbsenceStreaks(streaks)
      const scoresMap = {}
      ;(scoresR.data ?? []).forEach((row) => {
        if (!scoresMap[row.student_id]) scoresMap[row.student_id] = []
        scoresMap[row.student_id].push({
          id: row.id, exam_id: row.exam_id, exam_title: row.exams?.title,
          max_score_per_section: row.exams?.max_score_per_section, section_scores: row.section_scores,
          total_score: row.total_score, version: row.version, created_at: row.created_at,
        })
      })
      setExamScoresByStudent(scoresMap)
      const logsMap = {}
      ;(logsR.data ?? []).forEach((row) => { if (!logsMap[row.student_id]) logsMap[row.student_id] = []; logsMap[row.student_id].push(row) })
      setTodayLogsByStudent(logsMap)
      const loaded = lessonSessionsR.data ?? []
      setLessonSessions(loaded)
      setExamsList(examsR.data ?? [])
      // migration 051 غير مطبّق بعد → جدول ناقص → الخطأ يرجع قائمة فاضية بس،
      // والباقي شغال عادي زي ما هو (نفس مبدأ graceful في loadAll)
      setStandaloneExams((saExamsR.data ?? []).map((e) => ({ ...e, grade_scale: normalizeGradeScale(e.grade_scale) })))
      setStandaloneExamScores(saScoresR.data ?? [])
      // 056: تدقيق الامتحانات المنفصلة + الواجبات التفاعلية (graceful — جداول قديمة غير موجودة → فاضي)
      setStandaloneExamAudit(saAuditR.data ?? [])
      setHomeworkTasks(hwTasksR.data ?? [])
      setHomeworkSubmissions(hwSubsR.data ?? [])
      setOnlineExams(oeR.data ?? [])
      setOnlineExamAttempts(oaR.data ?? [])
      setActiveLessonId((current) => {
        if (current && loaded.some((lesson) => lesson.id === current)) return current
        const today = todayISO()
        const latestOpen = loaded.find((lesson) => lesson.status === 'open' && lesson.session_date === today)
        return latestOpen?.id || ''
      })
      // الأرشفة التلقائية تشتغل على الداتا الطازة مباشرة (رجعيًا: بتفحص الحصص
      // اللي فاتت فعلًا من أول تشغيل — مش من الحصص الجاية بس)
      runAutoArchiveCheck({ students: st, sessions: loaded, attendance })
    } catch (err) {
      console.error('Failed to load data:', err)
      showToast(isArabicRef.current ? 'فشل تحميل البيانات' : 'Failed to load data', 'error')
    } finally { setLoading(false) }
  }, [showToast, effectiveTeacherId, runAutoArchiveCheck])

  useEffect(() => { loadAll() }, [loadAll])

  // ═══ AUTO-CLOSE FORGOTTEN SESSIONS (owner live-review item 17) ═══
  // A session left running closes ITSELF AUTO_CLOSE_GRACE_HOURS after its
  // SCHEDULED end, so a forgotten session can never stay «جارية الآن»
  // forever. The close is QUIET BY DESIGN: status flips to 'completed' and
  // attendance is kept exactly as it was — it never runs finishLesson's
  // notify path, so nothing is sent to parents. Per-lesson idempotence is
  // guaranteed by the `.eq('status', 'open')` guard (whoever closes first
  // wins; the loser updates 0 rows).
  const sweepAutoCloseRef = useRef(false)
  const sweepAutoCloseLessons = useCallback(async () => {
    if (sweepAutoCloseRef.current) return
    const sessions = lessonSessionsRef.current || []
    const open = sessions.filter((l) => l?.status === 'open')
    if (!open.length) return
    sweepAutoCloseRef.current = true
    try {
      const now = Date.now()
      for (const lesson of open) {
        // OWNER RULE (أي حصة في أي وقت): الحصة اللي المدرس فاتحها في الـ
        // workspace دلوقتي مستثنية من الإغلاق التلقائي — جلسة بتاريخ قديم
        // أو حصة النهارده اللي بيكمل فيها بعد الويندو، كلها بتفضل مفتوحة
        // لحد ما ينهيها بنفسه. الحصص المنسية (مش مفتوحة على الشاشة) بتقفل
        // صامت زي ما هي.
        if (lesson.id === activeLessonIdRef.current) continue
        const deadline = autoCloseDeadlineFor(lesson, groupScheduleRef.current, settingsRef.current?.group_meta || {})
        if (!deadline || now < deadline.getTime()) continue
        const endedAt = new Date().toISOString()
        const { error, count } = await supabase
          .from('lesson_sessions')
          .update({ status: 'completed', ended_at: endedAt, updated_at: endedAt })
          .eq('id', lesson.id)
          .eq('status', 'open')
          .select('id', { count: 'exact' })
        if (error) { console.warn('[auto-close] failed for', lesson.id, error.message); continue }
        if ((count || 0) > 0) {
          setLessonSessions((prev) => prev.map((l) => (l.id === lesson.id && l.status === 'open' ? { ...l, status: 'completed', ended_at: endedAt, updated_at: endedAt } : l)))
        }
      }
    } finally { sweepAutoCloseRef.current = false }
  }, [])

  // Sweep on data arrival, on a slow interval, and on tab return — no
  // background churn while hidden (same visibility rule as the rest of the
  // low-wake surfaces).
  useEffect(() => {
    if (!effectiveTeacherId) return
    sweepAutoCloseLessons()
    const tick = () => { if (document.visibilityState === 'visible') sweepAutoCloseLessons() }
    const onVis = () => { if (document.visibilityState === 'visible') sweepAutoCloseLessons() }
    const timer = window.setInterval(tick, 10 * 60 * 1000)
    document.addEventListener('visibilitychange', onVis)
    return () => { window.clearInterval(timer); document.removeEventListener('visibilitychange', onVis) }
  }, [effectiveTeacherId, lessonSessions, sweepAutoCloseLessons])


  // PERF (performance round): exam writes used to trigger loadAll() — a full
  // 6-table refetch (students + ALL exam scores + 5,000 attendance + 500
  // sessions + 200 exams) — from up to THREE places at once (the realtime
  // echo, the save path itself, and single-cell edits in ExamsTab). Only the
  // two exam tables actually change, so this targeted refresh refetches just
  // those, in parallel. A 500ms trailing throttle coalesces bursts (e.g. the
  // realtime echo arriving right after the explicit refresh).
  const examRefreshTimerRef = useRef(null)
  const refreshExamData = useCallback(async ({ immediate = false } = {}) => {
    const run = async () => {
      examRefreshTimerRef.current = null
      const tid = teacherIdRef.current
      if (!tid) return
      const [examsR, scoresR] = await Promise.all([
        supabase.from('exams').select('*').eq('teacher_id', tid).order('created_at', { ascending: false }).limit(200),
        supabase.from('exam_scores').select('*, exams(title, max_score_per_section)').eq('teacher_id', tid).order('created_at').limit(4000),
      ])
      setExamsList(examsR.data ?? [])
      const scoresMap = {}
      ;(scoresR.data ?? []).forEach((row) => {
        if (!scoresMap[row.student_id]) scoresMap[row.student_id] = []
        scoresMap[row.student_id].push({
          id: row.id, exam_id: row.exam_id, exam_title: row.exams?.title,
          max_score_per_section: row.exams?.max_score_per_section, section_scores: row.section_scores,
          total_score: row.total_score, version: row.version, created_at: row.created_at,
        })
      })
      setExamScoresByStudent(scoresMap)
    }
    if (immediate) {
      if (examRefreshTimerRef.current) { clearTimeout(examRefreshTimerRef.current); examRefreshTimerRef.current = null }
      await run()
      return
    }
    if (examRefreshTimerRef.current) clearTimeout(examRefreshTimerRef.current)
    examRefreshTimerRef.current = setTimeout(run, 500)
  }, [])

  // الامتحانات المنفصلة — تحديث موجّه (الامتحانات + الدرجات + سجل التدقيق 056)
  const refreshStandaloneExams = useCallback(async () => {
    const tid = teacherIdRef.current
    if (!tid) return
    const [examsR, scoresR, auditR] = await Promise.all([
      supabase.from('standalone_exams').select('*').eq('teacher_id', tid).order('created_at', { ascending: false }).limit(200),
      supabase.from('standalone_exam_scores').select('*').eq('teacher_id', tid).order('created_at').limit(2000),
      supabase.from('standalone_exam_audit_logs').select('*').eq('teacher_id', tid).order('created_at', { ascending: false }).limit(150),
    ])
    setStandaloneExams((examsR.data ?? []).map((e) => ({ ...e, grade_scale: normalizeGradeScale(e.grade_scale) })))
    setStandaloneExamScores(scoresR.data ?? [])
    setStandaloneExamAudit(auditR.data ?? [])
  }, [])

  // OWNER LIVE-REVIEW (item 12): admin→teacher messages have a LIFETIME —
  // after BROADCAST_LIFETIME_DAYS they disappear from the teacher's list
  // (the bell popover + broadcast popup) and from the badge. The admin
  // panel keeps the history visible with an «منتهية» tag and manual delete.
  const BROADCAST_LIFETIME_DAYS = 14
  useEffect(() => {
    supabase.from('broadcast_messages').select('*').order('created_at', { ascending: false }).limit(10)
      .then(({ data }) => {
        const cutoff = Date.now() - BROADCAST_LIFETIME_DAYS * 24 * 60 * 60 * 1000
        const live = (data ?? []).filter((b) => b?.created_at && new Date(b.created_at).getTime() >= cutoff)
        setBroadcasts(live.slice(0, 3))
      })
  }, [])

  const refreshTodayGroups = useCallback(() => {
    if (!effectiveTeacherId) return
    // استعلام واحد لكل الصفوف: groupSchedule الكامل (معادين للمجموعة الواحدة)
    // + todayGroups مشتق منه ليوم اليوم.
    supabase.from('group_schedule').select('group_name, weekday, lesson_time').eq('teacher_id', effectiveTeacherId)
      .then(({ data }) => {
        const rows = data ?? []
        setGroupSchedule(rows)
        const todayWeekday = new Date().getDay()
        setTodayGroups(rows.filter((r) => Number(r.weekday) === todayWeekday))
      }).catch(() => {})
  }, [effectiveTeacherId])

  useEffect(() => { refreshTodayGroups() }, [refreshTodayGroups])

  // Day flip + tab visibility re-sync. PAGE VISIBILITY (owner rule 2026-12):
  // التحديث بيحصل لما التاب يرجع للظهور بس — مش وقت ما يتخفي (كان بيبعت
  // طلب في اللحظة اللي المستخدم سايب فيها الشاشة). المؤقت كذلك مش بيشتغل
  // والسايت مخفي.
  useEffect(() => {
    const check = () => { if (document.visibilityState === 'visible') refreshTodayGroups() }
    document.addEventListener('visibilitychange', check)
    const timer = window.setInterval(check, 10 * 60 * 1000)
    return () => { document.removeEventListener('visibilitychange', check); window.clearInterval(timer) }
  }, [refreshTodayGroups])

  // ══════════════════════════ REALTIME (single channel) ══════════════════════
  const activeLessonIdRef = useRef('')
  activeLessonIdRef.current = activeLessonId
  const streakTimersRef = useRef(new Map())
  const refreshAbsenceStreak = useCallback((studentId) => {
    if (!studentId || !effectiveTeacherId) return
    const timers = streakTimersRef.current
    if (timers.has(studentId)) clearTimeout(timers.get(studentId))
    timers.set(studentId, setTimeout(async () => {
      timers.delete(studentId)
      try {
        const { data } = await supabase.from('attendance_records').select('student_id, status, recorded_at')
          .eq('teacher_id', effectiveTeacherId).eq('student_id', studentId).order('recorded_at', { ascending: false }).limit(60)
        const records = data || []
        let streak = 0
        for (const r of records) { if (r.status === 'غائب') streak++; else break }
        setAbsenceStreaks((prev) => {
          const next = { ...prev }
          if (streak >= 3) next[studentId] = streak
          else delete next[studentId]
          return next
        })
      } catch { /* streak stays until next full load */ }
    }, 400))
  }, [effectiveTeacherId])
  useEffect(() => {
    const timers = streakTimersRef.current
    return () => { timers.forEach((tm) => clearTimeout(tm)); timers.clear() }
  }, [])

  useEffect(() => {
    if (!effectiveTeacherId) return
    // PERF: account switch cleanup — drop any broadcast sender channels
    // cached for a DIFFERENT teacher id (they used to leak for the tab's
    // lifetime after logout/login as another user).
    try { disposeOtherPortalRefreshSenders(effectiveTeacherId) } catch { /* best-effort */ }
    let channel
    const ping = (source) => { try { pingPortalRefresh(effectiveTeacherId, source) } catch { /* portal polls */ } }
    try {
      channel = supabase.channel(`realtime-${effectiveTeacherId}`)
        .on('postgres_changes', { event: '*', schema: 'public', table: 'students', filter: `teacher_id=eq.${effectiveTeacherId}` }, (payload) => {
          if (payload.eventType === 'INSERT') setStudents((prev) => (prev.some((s) => s.id === payload.new.id) ? prev : [...prev, payload.new]))
          else if (payload.eventType === 'UPDATE') setStudents((prev) => prev.map((s) => (s.id === payload.new.id ? payload.new : s)))
          else if (payload.eventType === 'DELETE') setStudents((prev) => prev.filter((s) => s.id !== payload.old.id))
          ping('students')
        })
        .on('postgres_changes', { event: 'INSERT', schema: 'public', table: 'behavior_logs', filter: `teacher_id=eq.${effectiveTeacherId}` }, (payload) => {
          const row = payload.new
          const rowDate = new Date(row.created_at)
          const todayStart = new Date(); todayStart.setHours(0, 0, 0, 0)
          if (rowDate < todayStart) return
          setTodayLogsByStudent((prev) => { const list = prev[row.student_id] || []; if (list.some((l) => l.id === row.id)) return prev; return { ...prev, [row.student_id]: [...list, row] } })
          ping('behavior_logs')
        })
        .on('postgres_changes', { event: '*', schema: 'public', table: 'lesson_sessions', filter: `teacher_id=eq.${effectiveTeacherId}` }, (payload) => {
          if (payload.eventType === 'DELETE') {
            const deletedId = payload.old.id
            setLessonSessions((prev) => prev.filter((lesson) => lesson.id !== deletedId))
            setActiveLessonId((cur) => (cur === deletedId ? '' : cur))
          } else {
            const row = payload.new
            setLessonSessions((prev) => {
              const idx = prev.findIndex((lesson) => lesson.id === row.id)
              if (idx === -1) return [row, ...prev]
              const next = [...prev]; next[idx] = row; return next
            })
          }
          ping('lesson_sessions')
        })
        .on('postgres_changes', { event: '*', schema: 'public', table: 'attendance_records', filter: `teacher_id=eq.${effectiveTeacherId}` }, (payload) => {
          if (payload.eventType === 'DELETE') {
            const removed = payload.old
            setLessonAttendanceByStudent((prev) => ((removed.lesson_session_id === activeLessonIdRef.current && prev[removed.student_id]?.id === removed.id) ? { ...prev, [removed.student_id]: undefined } : prev))
          } else {
            const row = payload.new
            // Guard: only true attendance rows (a wrong-table payload would
            // otherwise poison the map with an undefined student key).
            if (!row?.student_id) return
            setAllAttendance((prev) => [row, ...prev].slice(0, 5000))
            setLessonAttendanceByStudent((prev) => {
              if ((row.lesson_session_id || null) !== (activeLessonIdRef.current || null)) return prev
              const current = prev[row.student_id]
              if (current && current.id !== row.id && new Date(current.recorded_at || 0) > new Date(row.recorded_at || 0)) return prev
              return { ...prev, [row.student_id]: row }
            })
          }
          refreshAbsenceStreak(payload.new?.student_id || payload.old?.student_id)
          ping('attendance_records')
        })
        .on('postgres_changes', { event: '*', schema: 'public', table: 'exam_scores', filter: `teacher_id=eq.${effectiveTeacherId}` }, (payload) => {
          setExamScoresByStudent((prev) => {
            if (payload.eventType === 'DELETE') {
              const sid = payload.old.student_id
              const list = prev[sid] || []
              return { ...prev, [sid]: list.filter((r) => r.id !== payload.old.id) }
            }
            const row = payload.new
            const mapped = { id: row.id, exam_id: row.exam_id, exam_title: row.exams?.title || row.exam_title, max_score_per_section: row.exams?.max_score_per_section || row.max_score_per_section, section_scores: row.section_scores, total_score: row.total_score, version: row.version, created_at: row.created_at }
            const list = prev[row.student_id] || []
            const idx = list.findIndex((r) => r.id === row.id)
            if (idx === -1) return { ...prev, [row.student_id]: [...list, mapped] }
            const next = [...list]; next[idx] = mapped
            return { ...prev, [row.student_id]: next }
          })
          ping('exam_scores')
        })
        .on('postgres_changes', { event: '*', schema: 'public', table: 'exams', filter: `teacher_id=eq.${effectiveTeacherId}` }, () => {
          // PERF: targeted exam-tables refresh instead of full loadAll().
          refreshExamData()
        })
        .on('postgres_changes', { event: '*', schema: 'public', table: 'standalone_exams', filter: `teacher_id=eq.${effectiveTeacherId}` }, (payload) => {
          if (payload.eventType === 'DELETE') {
            const deletedId = payload.old.id
            setStandaloneExams((prev) => prev.filter((e) => e.id !== deletedId))
          } else {
            const row = { ...payload.new, grade_scale: normalizeGradeScale(payload.new?.grade_scale) }
            setStandaloneExams((prev) => {
              const idx = prev.findIndex((e) => e.id === row.id)
              if (idx === -1) return [row, ...prev]
              const next = [...prev]; next[idx] = row; return next
            })
          }
          ping('standalone_exams')
        })
        .on('postgres_changes', { event: '*', schema: 'public', table: 'standalone_exam_scores', filter: `teacher_id=eq.${effectiveTeacherId}` }, (payload) => {
          setStandaloneExamScores((prev) => {
            if (payload.eventType === 'DELETE') return prev.filter((r) => r.id !== payload.old.id)
            const row = payload.new
            const idx = prev.findIndex((r) => r.id === row.id)
            if (idx === -1) return [...prev, row]
            const next = [...prev]; next[idx] = row; return next
          })
          ping('standalone_exam_scores')
        })
        .on('postgres_changes', { event: '*', schema: 'public', table: 'group_schedule', filter: `teacher_id=eq.${effectiveTeacherId}` }, () => {
          refreshTodayGroups()
          ping('group_schedule')
        })
        .on('postgres_changes', { event: 'UPDATE', schema: 'public', table: 'teacher_settings', filter: `teacher_id=eq.${effectiveTeacherId}` }, () => {
          refreshSettings?.()
          ping('teacher_settings')
        })
        .on('postgres_changes', { event: 'INSERT', schema: 'public', table: 'broadcast_messages' }, (payload) => {
          setBroadcasts((prev) => [payload.new, ...prev].slice(0, 3))
          ping('broadcast_messages')
        })
        .subscribe()
    } catch (err) { console.warn('Realtime subscription failed:', err) }
    return () => { try { supabase.removeChannel(channel) } catch {} }
  }, [effectiveTeacherId, refreshAbsenceStreak, refreshTodayGroups, refreshSettings, loadAll, refreshExamData, refreshStandaloneExams])

  // Reconnect → refetch authoritative state (rule 23).
  useEffect(() => {
    const onOnline = () => { if (isOnline) { loadAll(); refreshTodayGroups() } }
    window.addEventListener('online', onOnline)
    return () => window.removeEventListener('online', onOnline)
  }, [isOnline, loadAll, refreshTodayGroups])

  // ══════════════════════════ DERIVED ═════════════════════════════════════════
  const groups = settings?.groups || []
  const groupMeta = settings?.group_meta || {}
  const ranks = settings?.ranks || []
  const activeLesson = useMemo(() => lessonSessions.find((lesson) => lesson.id === activeLessonId) || null, [lessonSessions, activeLessonId])

  // Load the per-lesson attendance map whenever the active lesson changes.
  useEffect(() => {
    let cancelled = false
    const loadLessonAttendance = async () => {
      if (!activeLessonId || !effectiveTeacherId) { setLessonAttendanceByStudent({}); return }
      const { data, error } = await supabase.from('attendance_records')
        .select('student_id, status, homework_status, recorded_at, id, lesson_session_id')
        .eq('teacher_id', effectiveTeacherId).eq('lesson_session_id', activeLessonId)
        .order('recorded_at', { ascending: false })
      if (cancelled) return
      if (error) { console.warn('Lesson attendance query failed:', error.message); setLessonAttendanceByStudent({}); return }
      const map = {}
      ;(data || []).forEach((row) => { if (!map[row.student_id]) map[row.student_id] = row })
      setLessonAttendanceByStudent(map)
    }
    loadLessonAttendance()
    return () => { cancelled = true }
  }, [activeLessonId, effectiveTeacherId])

  // PERF (performance round): this selector used to map FRESH student objects
  // on every call — and it's called in render bodies of 4 tabs, so downstream
  // useMemo deps invalidated every render and children could never be
  // memoized. Results are now cached per (students, lessonAttendance,
  // activeLesson) triple: same inputs → same array identity.
  const ssfCacheRef = useRef({ s: null, a: null, l: '', map: new Map() })
  const sessionStudentsFor = useCallback((groupName) => {
    if (!groupName) return []
    const cache = ssfCacheRef.current
    if (cache.s !== studentsRef.current || cache.a !== lessonAttendanceRef.current || cache.l !== activeLessonIdRef.current) {
      cache.s = studentsRef.current
      cache.a = lessonAttendanceRef.current
      cache.l = activeLessonIdRef.current
      cache.map = new Map()
    }
    if (cache.map.has(groupName)) return cache.map.get(groupName)
    // المؤرشفون خارج مسار العمل اليومي (حضور/درجات/تقارير) — سجلاتهم كاملة،
    // والاسترجاع من صفحة الطلاب أو شريط «المؤرشفون» هنا في تاب الحضور.
    const result = studentsRef.current.filter((s) => studentInGroup(s, groupName) && !s.archived).map((s) => ({
      ...s,
      attendance_status: activeLessonIdRef.current ? (lessonAttendanceRef.current[s.id]?.status || 'لم يرصد') : s.attendance_status,
      hw_status: activeLessonIdRef.current ? (lessonAttendanceRef.current[s.id]?.homework_status || 'لم يرصد') : s.hw_status,
    }))
    cache.map.set(groupName, result)
    return result
  }, [])

  const countsForLesson = useCallback((groupName, overrides = {}) => {
    const list = sessionStudentsFor(groupName)
    let present = 0, absent = 0, unrecorded = 0, hwDone = 0, hwApplicable = 0
    list.forEach((s) => {
      const att = overrides[s.id]?.attendance_status ?? s.attendance_status
      const hw = overrides[s.id]?.hw_status ?? s.hw_status
      if (att === 'حاضر') present++
      else if (att === 'غائب') absent++
      else unrecorded++
      if (att !== 'غائب') {
        hwApplicable++
        if (hw === 'مكتمل' || hw === 'تم') hwDone++
      }
    })
    return { present, absent, unrecorded, total: list.length, hwDone, hwApplicable }
  }, [sessionStudentsFor])

  // ══════════════════════════ ACTIONS ═════════════════════════════════════════
  const patchStudent = (id, patch, actionMeta) => {
    const prevStudent = studentsRef.current.find((s) => s.id === id)
    // Keep the ref in step with the optimistic state: a follow-up action in the
    // SAME tick (a coalesced attendance tap, a rollback-then-retry) must read
    // the values that are about to render, not last render's copy.
    if (prevStudent) studentsRef.current = studentsRef.current.map((s) => (s.id === id ? { ...s, ...patch } : s))
    setStudents((prev) => prev.map((s) => (s.id === id ? { ...s, ...patch } : s)))
    if (actionMeta && prevStudent) {
      pushAction({
        type: actionMeta.type || 'edit', description: actionMeta.description || 'تعديل بيانات طالب',
        undoFn: async () => {
          if (!isOnline) return
          const reverted = {}
          for (const k of Object.keys(patch)) reverted[k] = prevStudent[k]
          reverted.updated_at = new Date().toISOString()
          await supabase.from('students').update(reverted).eq('id', id)
          setStudents((prev) => prev.map((s) => (s.id === id ? { ...s, ...reverted } : s)))
        },
      })
    }
  }

  const logAction = async (studentId, note, pointsDelta = 0) => {
    const { data } = await supabase.from('behavior_logs').insert({ teacher_id: teacherIdRef.current, student_id: studentId, note, points_delta: pointsDelta }).select().single()
    if (data) setTodayLogsByStudent((prev) => ({ ...prev, [studentId]: [...(prev[studentId] || []), data] }))
  }

  // RAPID TAPS (QA 2026-12, power-user persona): a تفاعل/مخالفة tap while a
  // student's points write is in flight is NOT dropped — it coalesces in
  // pointsFollowRef and re-applies the moment the current write lands (the
  // optimistic pill already shows it, so the visible total and the DB stay
  // in step). Each tap is a deliberate increment, so taps ADD UP — never lost.
  const pointsFollowRef = useRef(new Map())
  const adjustPoints = async (id, amount, reason = 'تعديل يدوي') => {
    const s = studentsRef.current.find((x) => x.id === id); if (!s) return
    if (savingIdsRef.current.has(id)) {
      pointsFollowRef.current.set(id, { amount, reason })
      return
    }
    const isOnline = isOnlineRef.current
    const isArabic = isArabicRef.current
    setSavingIds((p) => new Set([...p, id]))
    const newPoints = s.points + amount
    const prevPoints = s.points
    try {
      if (!isOnline) {
        patchStudent(id, { points: newPoints }, { type: 'points', description: `${reason}: ${s.name}` })
        await addToQueue({ table: 'students', method: 'update', data: { points: newPoints, updated_at: new Date().toISOString() }, match: { id } })
        setSaveStatus('saved_locally')
      } else {
        patchStudent(id, { points: newPoints }, { type: 'points', description: `${reason}: ${s.name}` })
        const { error } = await supabase.from('students').update({ points: newPoints, updated_at: new Date().toISOString() }).eq('id', id)
        if (error) throw error
        await logAction(id, `${reason} (${amount > 0 ? '+' + amount : amount} نقطة)`, amount)
        flashSaved(id)
      }
      setUndoSnackbar({ visible: true, message: `${reason}: ${s.name}` })
    } catch {
      // ROLLBACK: the queued follow-up re-bases on the restored value, so a
      // failed tap never silently eats a later tap's increment.
      patchStudent(id, { points: prevPoints })
      showToast(isArabic ? `تعذر حفظ نقاط ${s.name}. حاول مرة أخرى.` : `Could not save points for ${s.name}. Please try again.`, 'error')
    } finally {
      setSavingIds((p) => { const n = new Set(p); n.delete(id); return n })
      const follow = pointsFollowRef.current.get(id)
      if (follow) {
        pointsFollowRef.current.delete(id)
        adjustPoints(id, follow.amount, follow.reason)
      }
    }
  }

  // opts.allowCompleted — EDIT PAST SESSION (owner request): the explicit
  // per-session edit mode (SessionWorkspace) passes this so a COMPLETED
  // lesson's attendance can be corrected through the same battle-tested
  // write path (points diff stays symmetric against the lesson's own rows).
  // RAPID TAPS (owner spec «تسجيل الحضور فيه تأخير», 2026-12): while a
  // student's save is in flight, a SECOND tap on the SAME student is not
  // dropped — the latest requested status coalesces in attendanceFollowRef
  // and re-applies the moment the current write lands. Different students
  // stay fully parallel; the row never locks, the UI never waits.
  const attendanceFollowRef = useRef(new Map())
  // PER-STUDENT SEQUENCE GUARD (owner spec «تسجيل الحضور فيه تأخير», 2026-12):
  // كل ضغطة بتاخد رقم متسلسل، وردّ السيرفر ميتطبقش غير لو هو الأحدث لسه —
  // فردّ متأخر على ضغطة قديمة مستحيل يكتب فوق علامة أحدث لنفس الطالب.
  const attendanceSeqRef = useRef(new Map())
  const nextAttendanceSeq = (id) => {
    const next = (attendanceSeqRef.current.get(id) || 0) + 1
    attendanceSeqRef.current.set(id, next)
    return next
  }
  const setAttendance = async (id, status, lessonIdOverride, opts = {}) => {
    try { localStorage.setItem('nokhba_used_attendance', '1') } catch { /* private mode */ }
    const s = studentsRef.current.find((x) => x.id === id); if (!s) return
    const lessonSessions = lessonSessionsRef.current
    const lessonAttendanceByStudent = lessonAttendanceRef.current
    const settings = settingsRef.current
    const isOnline = isOnlineRef.current
    const isArabic = isArabicRef.current
    const effectiveTeacherId = teacherIdRef.current
    let lessonId = null
    if (lessonIdOverride !== undefined) {
      lessonId = lessonIdOverride || null
    } else {
      const today = todayISO()
      lessonId = lessonSessions.find((lesson) => lessonCoversDay(lesson, today) && lesson.status === 'open' && studentAllGroups(s).includes(lesson.group_name))?.id || null
    }
    const targetLesson = lessonId ? lessonSessions.find((lesson) => lesson.id === lessonId) : null
    if (lessonId && targetLesson?.status === 'completed' && !opts?.allowCompleted) {
      showToast(isArabic ? 'الحصة دي منتهية بالفعل — افتح حصة جديدة عشان تسجل الحضور.' : 'This lesson is already completed — open a new lesson to record attendance.', 'error')
      return
    }
    // __force: الضغطة اللي جاية من طابور «آخر نية» لازم تتنفذ فعلًا حتى لو
    // الشكل المعروض بالفعل هو نفس الحالة — الشكل متفائل، والسيرفر لسه مش عليها.
    if (!opts?.__force) {
      if (lessonId && lessonAttendanceByStudent[id]?.status === status) return
      if (!lessonId && s.attendance_status === status) return
    }
    // رقم الضغطة يتاخد هنا (قبل أي انتظار): أي ردّ لضغطة أقدم بيبقى «مش
    // الأحدث» بمجرد إن المدرس ضغط تاني — حتى لو الضغطة التانية لسه مستنية
    // الكتابة الحالية تخلص (intent في attendanceFollowRef).
    const seq = nextAttendanceSeq(id)
    let pointsDiff = 0
    const previousAttendanceStatus = lessonId ? (lessonAttendanceByStudent[id]?.status || 'لم يرصد') : s.attendance_status
    if (previousAttendanceStatus === 'حاضر') pointsDiff -= settings.points_present
    if (previousAttendanceStatus === 'غائب') pointsDiff -= settings.points_absent
    if (status === 'حاضر') pointsDiff += settings.points_present
    else if (status === 'غائب') pointsDiff += settings.points_absent
    const newPoints = s.points + pointsDiff
    const prevState = { attendance_status: s.attendance_status, points: s.points }
    const studentPatch = { attendance_status: status, points: newPoints }

    // ── OPTIMISTIC FIRST (owner spec 2026-12) ────────────────────────────────
    // الحالة بتتطبق على الصف والعدادات في نفس اللحظة بالظبط — قبل أي await.
    // صف الحصة (lessonAttendanceByStudent) هو اللي شاشة الحضور بتقرأ منه
    // الاختيار والفلتر، فكان لازم يتحدث هنا فورًا مش بعد ردّ السيرفر.
    const previousLessonRow = lessonId ? (lessonAttendanceByStudent[id] || null) : null
    patchStudent(id, studentPatch)
    if (lessonId) {
      const optimisticRow = {
        ...(lessonAttendanceByStudent[id] || { student_id: id, lesson_session_id: lessonId, homework_status: s.hw_status || 'لم يرصد' }),
        student_id: id,
        lesson_session_id: lessonId,
        status,
        recorded_at: new Date().toISOString(),
      }
      // ref + state مع بعض، فأي ضغطة جاية في نفس التكّة تقرا الصف الجديد.
      lessonAttendanceRef.current = { ...lessonAttendanceRef.current, [id]: optimisticRow }
      setLessonAttendanceByStudent(lessonAttendanceRef.current)
    }
    // كتابة سابقة لسه شغالة على نفس الطالب؟ الشكل اتطبق فوق فورًا، والنية
    // الأخيرة بتتسجل وتتنفذ أول ما الكتابة الحالية تخلص — مفيش ضغطتين
    // متوازيين على نفس الصف ومفيش فقدان للأحدث.
    if (savingIdsRef.current.has(id)) {
      attendanceFollowRef.current.set(id, { status, lessonIdOverride, opts: opts || {} })
      return
    }
    setSavingIds((p) => new Set([...p, id]))
    try {
      if (!isOnline) {
        // الشكل اتطبق فوق خلاص (optimistic) — هنا الطابور المحلي بس، والـ
        // undo الموحّد تحت بيتسجل بالـ prevState الصح (مش بالشكل المتفائل).
        if (lessonId) {
          await addToQueue({ method: 'rpc', rpcName: 'upsert_lesson_attendance', rpcArgs: { p_lesson_session_id: lessonId, p_student_id: id, p_status: status } })
        } else {
          await addToQueue({ table: 'students', method: 'update', data: { attendance_status: status, points: newPoints, updated_at: new Date().toISOString() }, match: { id } })
          await addToQueue({ table: 'attendance_records', method: 'upsert', data: { teacher_id: effectiveTeacherId, student_id: id, status, homework_status: s.hw_status || 'لم يرصد' }, upsertOpts: { onConflict: 'teacher_id,student_id' } })
        }
        setSaveStatus('saved_locally')
      } else {
        try {
          // WRITE TIMEOUT (owner rule: أي عملية على السيرفر ليها سقف زمني):
          // شبكة معلّقة بتسقط بعد ATT_WRITE_TIMEOUT_MS فتروح لمسار الفشل
          // المجرّب: رجوع تلقائي للحالة السابقة + رسالة قصيرة + الزرار شغال.
          const { error: studentUpdateError } = await withTimeout(
            supabase.from('students').update({ ...studentPatch, updated_at: new Date().toISOString() }).eq('id', id),
            ATT_WRITE_TIMEOUT_MS,
          )
          if (studentUpdateError) throw studentUpdateError
          if (lessonId) {
            const { data, error: attendanceError } = await withTimeout(
              supabase.rpc('upsert_lesson_attendance', { p_lesson_session_id: lessonId, p_student_id: id, p_status: status }),
              ATT_WRITE_TIMEOUT_MS,
            )
            if (attendanceError) throw attendanceError
            // GUARD: ردّ متأخر ما يكتبش فوق علامة أحدث — صف السيرفر بيتطبق بس
            // لو مفيش ضغطة أحدث لنفس الطالب اتسجلت في الوقت ده.
            if (attendanceSeqRef.current.get(id) === seq) {
              setLessonAttendanceByStudent((prev) => ({ ...prev, [id]: data || { student_id: id, lesson_session_id: lessonId, status, homework_status: prev[id]?.homework_status || 'لم يرصد', recorded_at: new Date().toISOString() } }))
            }
          } else {
            const dayStart = new Date(); dayStart.setHours(0, 0, 0, 0)
            const dayEnd = new Date(dayStart); dayEnd.setDate(dayEnd.getDate() + 1)
            const { data: existingAttendance, error: attendanceLookupError } = await supabase.from('attendance_records').select('id')
              .eq('teacher_id', effectiveTeacherId).eq('student_id', id).is('lesson_session_id', null)
              .gte('recorded_at', dayStart.toISOString()).lt('recorded_at', dayEnd.toISOString())
              .order('recorded_at', { ascending: false }).limit(1).maybeSingle()
            if (attendanceLookupError) throw attendanceLookupError
            if (existingAttendance?.id) {
              const { error } = await supabase.from('attendance_records').update({ status, recorded_at: new Date().toISOString() }).eq('id', existingAttendance.id)
              if (error) throw error
              const { error: notificationError } = await supabase.from('student_notifications').insert({ teacher_id: effectiveTeacherId, student_id: id, title: 'تحديث الحضور', body: `تم تحديث حضور الطالب ${s.name}: ${status}.`, category: 'attendance', deep_link: '/' })
              if (notificationError) console.warn('Attendance-change notification failed:', notificationError.message)
            } else {
              const { error } = await supabase.from('attendance_records').insert({ teacher_id: effectiveTeacherId, student_id: id, status })
              if (error) throw error
            }
          }
          await logAction(id, `تسجيل الحضور: ${status}`, pointsDiff)
          flashSaved(id)
        } catch (error) {
          // ROLLBACK (كل حالات الفشل): الشكل المتفائل بيرجع للحالة اللي كانت
          // قبل الضغطة دي، واللي جاي بعدها في الطابور يعيد الحساب من الأساس
          // الصح (نقاط ومنطق مش مبنيين على كتابة فشلت).
          patchStudent(id, { attendance_status: prevState.attendance_status, points: prevState.points })
          if (lessonId) {
            const base = { ...lessonAttendanceRef.current }
            if (previousLessonRow) base[id] = previousLessonRow
            else delete base[id]
            lessonAttendanceRef.current = base
            setLessonAttendanceByStudent(base)
          }
          console.error('Save attendance failed:', error)
          showToast(isArabic ? `تعذر حفظ حضور ${s.name} (${status}). حاول مرة تانية.` : `Could not save attendance for ${s.name} (${status}). Please try again.`, 'error')
          return
        }
      }
      pushAction({
        type: 'attendance', description: `حضور ${s.name}: ${status}`,
        undoFn: async () => {
          if (lessonId) {
            const { data, error } = await supabase.rpc('upsert_lesson_attendance', { p_lesson_session_id: lessonId, p_student_id: id, p_status: previousAttendanceStatus })
            if (error) throw error
            if (data) setLessonAttendanceByStudent((prev) => ({ ...prev, [id]: data }))
          }
          const { error } = await supabase.from('students').update({ ...prevState, updated_at: new Date().toISOString() }).eq('id', id)
          if (error) throw error
          setStudents((prev) => prev.map((st) => (st.id === id ? { ...st, ...prevState } : st)))
        },
        redoFn: async () => {
          if (lessonId) {
            const { data, error } = await supabase.rpc('upsert_lesson_attendance', { p_lesson_session_id: lessonId, p_student_id: id, p_status: status })
            if (error) throw error
            if (data) setLessonAttendanceByStudent((prev) => ({ ...prev, [id]: data }))
          }
          const { error } = await supabase.from('students').update({ attendance_status: status, points: newPoints, updated_at: new Date().toISOString() }).eq('id', id)
          if (error) throw error
          setStudents((prev) => prev.map((st) => (st.id === id ? { ...st, attendance_status: status, points: newPoints } : st)))
        },
      })
      setUndoSnackbar({ visible: true, message: `حضور ${s.name}: ${status}` })
    } finally {
      setSavingIds((p) => { const n = new Set(p); n.delete(id); return n })
      // COALESCED RAPID TAP: a status requested while this save was in flight
      // re-applies now with __force — the shape is already showing it, but the
      // server still has the previous mark, so it must be written.
      const follow = attendanceFollowRef.current.get(id)
      if (follow) {
        attendanceFollowRef.current.delete(id)
        setAttendance(id, follow.status, follow.lessonIdOverride, { ...(follow.opts || {}), __force: true })
      }
    }
  }

  // RAPID TAPS (QA 2026-12): same coalescing contract as attendance/points —
  // a homework tap while the student's write is in flight queues here and
  // re-applies after the write lands (latest intent wins, nothing dropped,
  // buttons never freeze).
  const hwFollowRef = useRef(new Map())
  const updateHW = async (id, status, lessonIdOverride, opts = {}) => {
    const s = studentsRef.current.find((x) => x.id === id); if (!s) return
    if (savingIdsRef.current.has(id)) {
      hwFollowRef.current.set(id, { status, lessonIdOverride, opts: opts || {} })
      return
    }
    const lessonSessions = lessonSessionsRef.current
    const lessonAttendanceByStudent = lessonAttendanceRef.current
    const isOnline = isOnlineRef.current
    const isArabic = isArabicRef.current
    let lessonId = null
    if (lessonIdOverride !== undefined) {
      lessonId = lessonIdOverride || null
    } else {
      const today = todayISO()
      lessonId = lessonSessions.find((lesson) => lessonCoversDay(lesson, today) && lesson.status === 'open' && studentAllGroups(s).includes(lesson.group_name))?.id || null
    }
    const targetLesson = lessonId ? lessonSessions.find((lesson) => lesson.id === lessonId) : null
    if (lessonId && targetLesson?.status === 'completed' && !opts?.allowCompleted) {
      showToast(isArabic ? 'الحصة دي منتهية بالفعل — افتح حصة جديدة عشان تسجل الواجب.' : 'This lesson is already completed — open a new lesson to record homework.', 'error')
      return
    }
    setSavingIds((p) => new Set([...p, id]))
    const prevStatus = lessonId ? (lessonAttendanceByStudent[id]?.homework_status || 'لم يرصد') : (s.hw_status || 'لم يرصد')
    const studentPatch = { hw_status: status }
    try {
      if (!isOnline) {
        patchStudent(id, studentPatch, { type: 'homework', description: `واجب ${s.name}: ${status}` })
        await addToQueue({ table: 'students', method: 'update', data: { hw_status: status, updated_at: new Date().toISOString() }, match: { id } })
        if (lessonId) await addToQueue({ method: 'rpc', rpcName: 'upsert_lesson_homework', rpcArgs: { p_lesson_session_id: lessonId, p_student_id: id, p_homework_status: status } })
        setSaveStatus('saved_locally')
      } else {
        patchStudent(id, studentPatch)
        try {
          const { error: studentUpdateError } = await supabase.from('students').update({ hw_status: status, updated_at: new Date().toISOString() }).eq('id', id)
          if (studentUpdateError) throw studentUpdateError
          if (lessonId) {
            const { data: savedRow, error: homeworkError } = await supabase.rpc('upsert_lesson_homework', { p_lesson_session_id: lessonId, p_student_id: id, p_homework_status: status })
            if (homeworkError) throw homeworkError
            setLessonAttendanceByStudent((prev) => ({ ...prev, [id]: savedRow || { ...(prev[id] || {}), student_id: id, lesson_session_id: lessonId, homework_status: status, status: prev[id]?.status || 'لم يرصد', recorded_at: new Date().toISOString() } }))
          }
          await logAction(id, `تقييم الواجب: ${status}`)
          flashSaved(id)
        } catch (error) {
          patchStudent(id, { hw_status: prevStatus })
          console.error('Save homework failed:', error)
          showToast(isArabic ? `تعذر حفظ واجب ${s.name} (${status}). حاول مرة تانية.` : `Could not save homework for ${s.name} (${status}). Please try again.`, 'error')
          return
        }
      }
      pushAction({
        type: 'homework', description: `واجب ${s.name}: ${status}`,
        undoFn: async () => {
          if (lessonId) {
            const { data, error } = await supabase.rpc('upsert_lesson_homework', { p_lesson_session_id: lessonId, p_student_id: id, p_homework_status: prevStatus })
            if (error) throw error
            if (data) setLessonAttendanceByStudent((prev) => ({ ...prev, [id]: data }))
          }
          const { error } = await supabase.from('students').update({ hw_status: prevStatus, updated_at: new Date().toISOString() }).eq('id', id)
          if (error) throw error
          setStudents((prev) => prev.map((st) => (st.id === id ? { ...st, hw_status: prevStatus } : st)))
        },
        redoFn: async () => {
          if (lessonId) {
            const { data, error } = await supabase.rpc('upsert_lesson_homework', { p_lesson_session_id: lessonId, p_student_id: id, p_homework_status: status })
            if (error) throw error
            if (data) setLessonAttendanceByStudent((prev) => ({ ...prev, [id]: data }))
          }
          const { error } = await supabase.from('students').update({ hw_status: status, updated_at: new Date().toISOString() }).eq('id', id)
          if (error) throw error
          setStudents((prev) => prev.map((st) => (st.id === id ? { ...st, hw_status: status } : st)))
        },
      })
      setUndoSnackbar({ visible: true, message: `واجب ${s.name}: ${status}` })
    } finally {
      setSavingIds((p) => { const n = new Set(p); n.delete(id); return n })
      const follow = hwFollowRef.current.get(id)
      if (follow) {
        hwFollowRef.current.delete(id)
        updateHW(id, follow.status, follow.lessonIdOverride, { ...(follow.opts || {}), allowCompleted: (follow.opts || {}).allowCompleted || opts?.allowCompleted })
      }
    }
  }

  // ══════════════════════════ LESSON LIFECYCLE ════════════════════════════════
  // `date` (owner rule — أي حصة في أي وقت): a date OTHER than today opens that
  // day's session normally — a saved lesson re-opens as-is (completed or still
  // open), and a day with NO saved session now OPENS a new one for that date
  // (past or future) instead of blocking: the teacher may have forgotten to
  // log yesterday, or wants to prepare ahead. The workspace shows a gentle
  // «مش حصة النهارده» notice while everything edits exactly like today.
  const openLessonForGroup = useCallback(async (groupName, { silent = false, forceNew = false, date } = {}) => {
    if (!groupName || !teacherIdRef.current) return null
    const lessonSessions = lessonSessionsRef.current
    const groupMeta = settingsRef.current?.group_meta || {}
    const isArabic = isArabicRef.current
    const today = todayISO()
    const reviewDay = date && date !== today ? date : null
    if (reviewDay) {
      // Task 65: مراجعة يوم تقع بمعاد إضافي للحصة كذلك تفتح (extra_dates)
      const existing = lessonSessions.find((lesson) => lesson.group_name === groupName && lessonCoversDay(lesson, reviewDay))
      if (existing) {
        setActiveLessonId(existing.id)
        return existing
      }
      const meta = groupMeta[groupName] || {}
      const { data, error } = await supabase.from('lesson_sessions').insert({
        teacher_id: effectiveTeacherId, group_name: groupName, stage: meta.stage || null,
        session_date: reviewDay, status: 'open', lesson_topic: '', homework_text: '', video_link: '',
      }).select().single()
      if (error || !data) { showToast(isArabic ? 'لم نقدر نفتح الحصة. تأكد من اتصال الإنترنت.' : 'Could not open the session. Check your connection.', 'error'); return null }
      setLessonSessions((prev) => [data, ...prev])
      setActiveLessonId(data.id)
      setLessonAttendanceByStudent({})
      if (!silent) showToast(isArabic ? `اتفتحت حصة جديدة بتاريخ ${reviewDay} — سجّل الحضور وبيانات الحصة عادي.` : `New session opened for ${reviewDay}. Record attendance as usual.`, 'success')
      return data
    }
    const existingOpen = lessonSessions.find((lesson) => lesson.group_name === groupName && lesson.session_date === today && lesson.status === 'open')
    if (existingOpen) { setActiveLessonId(existingOpen.id); return existingOpen }
    if (!forceNew) {
      const existingToday = lessonSessions.find((lesson) => lesson.group_name === groupName && lesson.session_date === today)
      if (existingToday) {
        setActiveLessonId(existingToday.id)
        if (!silent) showToast(isArabic ? 'حصة النهارده محفوظة ومنتهية بالفعل — بياناتها ظاهرة دلوقتي. لو محتاج حصة تانية اضغط «فتح حصة جديدة».' : 'Today\'s lesson is already saved and completed — its data is shown now. Use "Open new session" if you need another one.', 'info')
        return existingToday
      }
    }
    const meta = groupMeta[groupName] || {}
    const { data, error } = await supabase.from('lesson_sessions').insert({
      teacher_id: effectiveTeacherId, group_name: groupName, stage: meta.stage || null,
      session_date: today, status: 'open', lesson_topic: '', homework_text: '', video_link: '',
    }).select().single()
    if (error || !data) { showToast(isArabic ? 'لم نقدر نفتح الحصة. تأكد من اتصال الإنترنت.' : 'Could not open the session. Check your connection.', 'error'); return null }
    setLessonSessions((prev) => [data, ...prev])
    setActiveLessonId(data.id)
    setLessonAttendanceByStudent({})
    if (!silent) showToast(isArabic ? 'اتفتحت الحصة. سجّل الحضور واكتب الدرس والواجب ثم اضغط إنهاء الحصة.' : 'Session opened. Record attendance, add the lesson and homework, then finish.', 'success')
    return data
  }, [showToast])

  const saveSessionContent = async (lessonId, draft, opts = {}) => {
    if (!lessonId) return false
    const lesson = lessonSessionsRef.current.find((l) => l.id === lessonId)
    if (lesson?.status === 'completed' && !opts?.allowCompleted) { showToast(isArabicRef.current ? 'الحصة منتهية ولا يمكن تعديلها' : 'This session is completed and cannot be edited', 'error'); return false }
    const payload = {
      lesson_topic: draft.lesson_topic || '', homework_text: draft.homework_text || '',
      video_link: draft.video_link || '', updated_at: new Date().toISOString(),
    }
    const prev = lesson
    const isOnline = isOnlineRef.current
    const isArabic = isArabicRef.current
    const effectiveTeacherId = teacherIdRef.current
    if (!isOnline) {
      await addToQueue({ table: 'lesson_sessions', method: 'update', data: payload, match: { id: lessonId } })
      setLessonSessions((items) => items.map((lesson) => (lesson.id === lessonId ? { ...lesson, ...payload } : lesson)))
      setSaveStatus('saved_locally')
      showToast(isArabic ? 'تم حفظ بيانات الحصة محليًا' : 'Session data saved locally', 'info')
      return true
    }
    setSaveStatus('saving'); setIsSaving(true)
    try {
      const { error: updateError, count } = await supabase
        .from('lesson_sessions').update(payload, { count: 'exact' })
        .eq('id', lessonId).eq('teacher_id', effectiveTeacherId)
      if (updateError) throw updateError
      if (count === 0) throw new Error(isArabic ? 'الحصة غير موجودة أو انتهت صلاحية الوصول إليها.' : 'The session was not found or is no longer accessible.')
      setLessonSessions((items) => items.map((lesson) => (lesson.id === lessonId ? { ...lesson, ...payload } : lesson)))
      setSaveStatus('saved'); setLastSavedAt(new Date())
      pushAction({
        type: 'lesson_content', description: `حفظ بيانات حصة: ${lesson?.group_name || ''}`,
        undoFn: async () => {
          if (!prev) return
          const restorePayload = { lesson_topic: prev.lesson_topic || '', homework_text: prev.homework_text || '', video_link: prev.video_link || '', updated_at: new Date().toISOString() }
          const { error: restoreError } = await supabase.from('lesson_sessions').update(restorePayload).eq('id', lessonId).eq('teacher_id', effectiveTeacherId)
          if (restoreError) throw restoreError
          setLessonSessions((items) => items.map((lesson) => (lesson.id === lessonId ? { ...lesson, ...restorePayload } : lesson)))
        },
      })
      return true
    } catch (error) {
      console.error('Save lesson data error:', error)
      setSaveStatus('error')
      const detail = String(error?.message || '').trim()
      const safeDetail = detail && !/stack|supabase|postgres|permission denied|row-level security/i.test(detail) ? `: ${detail}` : ''
      showToast(`${isArabic ? 'تعذر حفظ تقدم الحصة' : 'Could not save session progress'}${safeDetail}`, 'error')
      return false
    } finally { setIsSaving(false) }
  }

  const validateLessonState = async (lessonId) => {
    const validAttendance = new Set(['حاضر', 'غائب', 'لم يرصد'])
    const lessonAttendanceByStudent = lessonAttendanceRef.current
    const isOnline = isOnlineRef.current
    const isArabic = isArabicRef.current
    const effectiveTeacherId = teacherIdRef.current
    const localRows = Object.values(lessonAttendanceByStudent).filter(Boolean)
    const localInvalid = localRows.find((row) => !validAttendance.has(row.status))
    if (localInvalid) throw new Error(isArabic ? 'تم اكتشاف حالة حضور غير صحيحة. راجع الطالب قبل الحفظ.' : 'An invalid attendance state was detected. Review the student before saving.')
    if (!isOnline) return { rows: localRows }
    const { data: rows, error } = await supabase.from('attendance_records')
      .select('student_id, status, homework_status, recorded_at, lesson_session_id')
      .eq('teacher_id', effectiveTeacherId).eq('lesson_session_id', lessonId).order('recorded_at', { ascending: false }).limit(5000)
    if (error) throw error
    const seen = new Set()
    const duplicate = (rows || []).find((row) => { if (seen.has(row.student_id)) return true; seen.add(row.student_id); return false })
    if (duplicate) throw new Error(isArabic ? 'تم اكتشاف أكثر من سجل لنفس الطالب داخل الحصة. لم يتم إنهاء الحصة.' : 'Duplicate attendance rows were detected. The session was not finalized.')
    const invalid = (rows || []).find((row) => !validAttendance.has(row.status))
    if (invalid) throw new Error(isArabic ? 'تم اكتشاف حالة حضور غير صحيحة. لم يتم إنهاء الحصة.' : 'An invalid attendance state was detected. The session was not finalized.')
    return { rows: rows || [] }
  }

  const finishLesson = useCallback(async (lessonId, groupName) => {
    const lesson = lessonSessionsRef.current.find((l) => l.id === lessonId) || (lessonId ? { id: lessonId } : null)
    const targetGroup = groupName || lesson?.group_name
    const isArabic = isArabicRef.current
    const isOnline = isOnlineRef.current
    const students = studentsRef.current
    const effectiveTeacherId = teacherIdRef.current
    if (!lessonId) { showToast(isArabic ? 'افتح الحصة أولاً' : 'Open a session first', 'error'); return false }
    if (lesson?.status === 'completed') { showToast(isArabic ? 'الحصة دي منتهية بالفعل' : 'This session is already completed', 'info'); return false }
    setSaveStatus('saving')
    try {
      await validateLessonState(lessonId)
      if (!isOnline) {
        await addToQueue({ method: 'rpc', rpcName: 'finalize_lesson_session', rpcArgs: { p_lesson_session_id: lessonId } })
        const endedAt = new Date().toISOString()
        setLessonSessions((prev) => prev.map((l) => (l.id === lessonId ? { ...l, status: 'completed', ended_at: endedAt, updated_at: endedAt } : l)))
        setSaveStatus('finalized')
        showToast(isArabic ? 'تم حفظ البيانات وتجهيز إنهاء الحصة للمزامنة عند عودة الاتصال.' : 'Session data saved and finalization queued until you are back online.', 'info')
        return true
      }
      const { data: finalizeResult, error: finalizeError } = await supabase.rpc('finalize_lesson_session', { p_lesson_session_id: lessonId })
      if (finalizeError) throw finalizeError
      const endedAt = new Date().toISOString()
      setLessonSessions((prev) => prev.map((l) => (l.id === lessonId ? { ...l, status: 'completed', ended_at: endedAt, updated_at: endedAt } : l)))
      const { data: finalRows, error: rowsError } = await supabase.from('attendance_records')
        .select('student_id, status, homework_status, recorded_at, lesson_session_id')
        .eq('teacher_id', effectiveTeacherId).eq('lesson_session_id', lessonId).order('recorded_at', { ascending: false }).limit(5000)
      if (rowsError) throw rowsError
      const finalMap = (finalRows || []).reduce((map, row) => { if (!map[row.student_id] || new Date(row.recorded_at) > new Date(map[row.student_id].recorded_at)) map[row.student_id] = row; return map }, {})
      const groupStudents = students.filter((s) => studentInGroup(s, targetGroup))
      const missingFinalState = groupStudents.some((student) => !finalMap[student.id] || !['حاضر', 'غائب'].includes(finalMap[student.id].status))
      if (missingFinalState) throw new Error(isArabic ? 'لم يكتمل سجل الحضور لكل طلاب المجموعة. لم يتم إرسال التحديث.' : 'The final attendance state is incomplete. The portal update was not sent.')
      setLessonAttendanceByStudent(finalMap)
      const notifications = groupStudents.map((student) => {
        const finalState = finalMap[student.id]
        const finalAttendance = finalState?.status || 'لم يرصد'
        const finalHomework = finalState?.homework_status || 'لم يرصد'
        return { teacher_id: effectiveTeacherId, student_id: student.id, title: 'تحديث الحصة النهائي', body: `تم حفظ وإنهاء حصة ${targetGroup}. الحالة النهائية: ${finalAttendance}. الواجب: ${finalHomework}. ${lesson?.lesson_topic ? `الدرس: ${lesson.lesson_topic}. ` : ''}${lesson?.homework_text ? `تفاصيل الواجب: ${lesson.homework_text}` : 'لا يوجد واجب مسجل.'}`.trim(), category: 'attendance', deep_link: '/' }
      })
      if (notifications.length) {
        const { error: notificationError } = await supabase.from('student_notifications').insert(notifications)
        if (notificationError) throw notificationError
      }
      // ── TEACHER SESSION REPORT → the bell (owner spec: the session report
      // is the teacher's most important notification after every session,
      // sent ONCE, with the real numbers, and persistent in the Notification
      // Center instead of vanishing). Best-effort: never blocks finishing.
      try {
        const present = groupStudents.filter((s) => finalMap[s.id]?.status === 'حاضر').length
        const absent = groupStudents.filter((s) => finalMap[s.id]?.status === 'غائب').length
        const hwDone = groupStudents.filter((s) => ['مكتمل', 'تم'].includes(finalMap[s.id]?.homework_status || '')).length
        const hwApplicable = groupStudents.filter((s) => ['مكتمل', 'تم', 'ناقص', 'لم يتم'].includes(finalMap[s.id]?.homework_status || '')).length
        const lessonExams = (examsListRef.current || []).filter((e) => e.lesson_session_id === lessonId)
        let examAvg = null
        if (lessonExams.length) {
          let earned = 0
          let max = 0
          for (const s of groupStudents) {
            const sc = (examScoresByStudentRef.current[s.id] || []).find((x) => x.exam_id === lessonExams[0].id)
            if (!sc) continue
            const sections = Object.keys(sc.section_scores || {}).length || 1
            const scMax = Number(sc.max_score_per_section || 0) * sections
            if (scMax > 0 && Number.isFinite(Number(sc.total_score))) { earned += Number(sc.total_score); max += scMax }
          }
          // (earned*100)/max — integer-safe rounding (0.575*100 float trap)
          if (max) examAvg = Math.round((earned * 100) / max)
        }
        const reportBody = `الحضور: ${present} حاضر / ${absent} غياب · الواجب: ${hwDone}/${hwApplicable} مكتمل${examAvg != null ? ` · متوسط الامتحان: ${examAvg}%` : ''}${lesson?.lesson_topic ? ` · الدرس: ${lesson.lesson_topic}` : ''}`
        await supabase.from('teacher_notification_events').insert({
          teacher_id: effectiveTeacherId,
          event_type: 'other',
          title: `تقرير جلسة ${targetGroup} — ${lesson?.session_date || ''}`.trim(),
          body: reportBody,
        })
      } catch (reportError) { console.warn('teacher session report insert failed:', reportError?.message) }
      setSaveStatus('finalized')
      const summary = finalizeResult?.present_count !== undefined ? ` حاضر: ${finalizeResult.present_count} · غائب: ${finalizeResult.absent_count}` : ''
      showToast(isArabic ? `تم حفظ البيانات وإنهاء الحصة وتسجيلها في السجل.${summary}` : `Session data saved, finalized, and logged.${summary}`, 'success')
      return true
    } catch (error) {
      setSaveStatus('error')
      showToast(isArabic ? `لم يتم إنهاء الحصة: ${error.message || 'راجع البيانات وحاول مرة أخرى'}` : `Session was not finalized: ${error.message || 'Review the data and try again'}`, 'error')
      return false
    } finally { setSaveStatus('idle') }
  }, [showToast, validateLessonState])

  // FIX (teacher report "تعذر رصد الغائبين"): the old implementation called
  // the `mark_group_absences` RPC, which was missing/unavailable in this
  // environment — the button always tosted "تعذر رصد الغائبين" even though
  // marking a single student absent worked. It now reuses the SAME proven
  // per-student write path as manual marking and markAllPresent (autosave,
  // points, offline queue): mark every UNRECORDED student of the group's
  // lesson as غائب, in parallel (same wall-clock as one round-trip).
  const markGroupAbsences = async (groupName, lessonIdOverride, opts = {}) => {
    const isArabic = isArabicRef.current
    if (!groupName) return 0
    const list = studentsRef.current.filter((s) => studentInGroup(s, groupName))
    const attendance = lessonAttendanceRef.current
    const pending = list.filter((s) => {
      const current = lessonIdOverride ? attendance[s.id]?.status : s.attendance_status
      return current !== 'حاضر' && current !== 'غائب'
    })
    await Promise.all(pending.map((s) => setAttendance(s.id, 'غائب', lessonIdOverride, opts)))
    const count = pending.length
    if (count > 0) showToast(isArabic ? `تم رصد ${count} طالب غائب` : `Marked ${count} students absent`, 'success')
    else showToast(isArabic ? 'لا يوجد طلاب غير مرصدين — الكل مسجل بالفعل' : 'No unmarked students left', 'info')
    return count
  }

  // PERF (performance round): the loop used to `await setAttendance` per
  // student — N sequential write chains (3 writes each) meant marking a
  // 30-student group present took 90 serialized round-trips. Each student's
  // write is fully independent (per-student RPC + per-student points row),
  // so they now run in parallel: wall-clock ≈ 1 round-trip.
  const markAllPresent = async (groupName, lessonIdOverride, opts = {}) => {
    const list = studentsRef.current.filter((s) => studentInGroup(s, groupName))
    const lessonAttendanceByStudent = lessonAttendanceRef.current
    const pending = list.filter((s) => {
      const current = lessonIdOverride ? lessonAttendanceByStudent[s.id]?.status : s.attendance_status
      return current !== 'حاضر'
    })
    await Promise.all(pending.map((s) => setAttendance(s.id, 'حاضر', lessonIdOverride, opts)))
    const count = pending.length
    if (count > 0) showToast(isArabicRef.current ? `تم تسجيل ${count} طالب حاضر` : `Marked ${count} students present`, 'success')
    else showToast(isArabicRef.current ? 'الكل مسجل حاضر بالفعل' : 'Everyone is already marked present', 'info')
    return count
  }

  // ══════════════════════════ STUDENTS CRUD ═══════════════════════════════════
  const saveStudent = async (form, editing) => {
    if (isSavingRef.current) return { ok: false }
    const isArabic = isArabicRef.current
    const students = studentsRef.current
    const effectiveTeacherId = teacherIdRef.current
    const cleanName = String(form?.name || '').trim()
    if (!cleanName) { showToast(isArabic ? 'اكتب اسم الطالب أولاً' : 'Enter the student name first', 'error'); return { ok: false } }
    if (!effectiveTeacherId) { showToast(isArabic ? 'لم يتم تحميل حساب المدرس بعد، أعد المحاولة' : 'Teacher account is still loading; please try again', 'error'); return { ok: false } }
    // Flexible contacts (migration 068): at least ONE of the two numbers is
    // required — the pair is rejected only when both are empty.
    if (parentPhoneRef.current && !String(form?.phone || '').trim() && !String(form?.parent_phone || '').trim()) {
      showToast(isArabic ? 'أدخل رقمًا واحدًا على الأقل — رقم الطالب أو رقم ولي الأمر' : 'Enter at least one phone — student or guardian', 'error')
      return { ok: false }
    }
    setIsSaving(true)
    try {
      if (editing) {
        const id = editing.id
        const prev = students.find((s) => s.id === id)
        const patch = { name: form.name, phone: form.phone, stage: form.stage, group_name: form.group }
        if (parentPhoneRef.current) patch.parent_phone = String(form.parent_phone || '').trim() || null
        if (multiGroupRef.current && Array.isArray(form.extra_groups)) patch.extra_groups = form.extra_groups
        patchStudent(id, patch, { type: 'student_update', description: `تعديل: ${form.name}` })
        const { error } = await supabase.from('students').update({ ...patch, updated_at: new Date().toISOString() }).eq('id', id)
        if (error) throw error
        pushAction({
          type: 'student_update', description: `تعديل: ${form.name}`,
          undoFn: async () => {
            if (!prev) return
            const prevRow = { name: prev.name, phone: prev.phone, stage: prev.stage, group_name: prev.group_name, updated_at: new Date().toISOString() }
            if (parentPhoneRef.current) prevRow.parent_phone = prev.parent_phone || null
            if (multiGroupRef.current && Array.isArray(prev.extra_groups)) prevRow.extra_groups = prev.extra_groups
            await supabase.from('students').update(prevRow).eq('id', id)
            setStudents((p) => p.map((s) => (s.id === id ? prev : s)))
          },
        })
        showToast(t('data_loaded'), 'success')
        return { ok: true }
      }
      // Duplicate rules (44k + 068): same NAME still blocks — that's a real
      // double-add risk. A repeated CONTACT number (student's own or guardian's,
      // compared against BOTH columns) no longer blocks: siblings legitimately
      // share one guardian's WhatsApp number, so the teacher gets a warning
      // toast and the save proceeds normally.
      const normalizedName = cleanName.toLowerCase()
      const nameDupe = students.find((s) => s.name.trim().toLowerCase() === normalizedName)
      if (nameDupe) {
        showToast(`${t('duplicate_student') || 'يوجد طالب بنفس البيانات'} (${t('same_name') || 'نفس الاسم'}: ${nameDupe.name})`, 'error')
        return { ok: false, duplicate: nameDupe }
      }
      const newPhone = String(form.phone || '').trim()
      const newGuardian = parentPhoneRef.current ? String(form.parent_phone || '').trim() : ''
      const contactDupeRow = students.find((s) => (
        (newPhone && (s.phone === newPhone || s.parent_phone === newPhone))
        || (newGuardian && (s.phone === newGuardian || s.parent_phone === newGuardian))
      )) || null
      if (contactDupeRow) {
        showToast(
          isArabic
            ? `تنبيه: نفس رقم التواصل مسجّل للطالب «${contactDupeRow.name}» — تم الحفظ عادي (أخوة لنفس الوالد أمر طبيعي)`
            : `Note: same contact number is already registered to "${contactDupeRow.name}" — saved anyway (siblings may share a guardian)`,
          'warning', 6000,
        )
      }
      const payload = { teacher_id: effectiveTeacherId, code: generateStudentCode(), name: cleanName, phone: String(form.phone || '').trim(), stage: form.stage || null, group_name: form.group || null, points: 0, warnings: 0, attendance_status: 'لم يرصد', hw_status: 'لم يرصد' }
      if (parentPhoneRef.current) payload.parent_phone = String(form.parent_phone || '').trim() || null
      if (multiGroupRef.current) payload.extra_groups = Array.isArray(form.extra_groups) ? form.extra_groups : []
      const { data, error } = await supabase.from('students').insert(payload).select().single()
      if (error) throw error
      setStudents((prev) => [...prev, data])
      pushAction({
        type: 'student_add', description: `إضافة: ${cleanName}`,
        undoFn: async () => {
          await supabase.from('students').delete().eq('id', data.id)
          setStudents((prev) => prev.filter((s) => s.id !== data.id))
        },
      })
      setUndoSnackbar({ visible: true, message: `إضافة: ${cleanName}` })
      showToast(t('data_loaded'), 'success')
      return { ok: true, student: data }
    } catch (error) {
      console.error('Save student error:', error)
      showToast(error?.message || 'تعذر حفظ الطالب', 'error')
      return { ok: false }
    } finally { setIsSaving(false) }
  }

  // Bulk multi-row add — validates all rows first, then saves all (rule 19).
  // validateBulkRows is PURE (never writes); bulkAddStudents commits only
  // after the caller has shown the review step.
  // 44k + 068: duplicate CONTACT numbers (within the list or vs existing
  // students, over BOTH columns) are severity 'warning' — siblings share one
  // guardian's number. Missing name / bad format / duplicate NAME stay
  // blocking. Flexible contacts: each row needs at least ONE valid number of
  // the two (only enforced while the parent_phone column is migrated).
  const validateBulkRows = useCallback((rows) => {
    const students = studentsRef.current
    const flexible = parentPhoneRef.current
    const phoneRe = /^(01[0125]\d{8}|\+?201[0125]\d{8}|00201[0125]\d{8})$/
    const problems = []
    const seenNames = new Set()
    const seenPhones = new Set()
    rows.forEach((row, i) => {
      const label = `طالب ${i + 1}`
      if (!String(row.name || '').trim()) problems.push({ index: i, label, field: 'name', reason: 'الاسم مفقود' })
      const phone = String(row.phone || '').trim()
      if (phone && !phoneRe.test(phone.replace(/\s/g, ''))) {
        problems.push({ index: i, label, field: 'phone', reason: 'رقم الهاتف غير صحيح' })
      }
      const guardianPhone = flexible ? String(row.parent_phone || '').trim() : ''
      if (guardianPhone && !phoneRe.test(guardianPhone.replace(/\s/g, ''))) {
        problems.push({ index: i, label, field: 'parent_phone', reason: 'رقم ولي الأمر غير صحيح' })
      }
      // Flexible contacts rule: the row is rejected ONLY when BOTH numbers
      // are empty (one of the two is enough).
      if (flexible && !phone && !guardianPhone) {
        problems.push({ index: i, label, field: 'contact', reason: 'أدخل رقم الطالب أو رقم ولي الأمر — واحد على الأقل' })
      }
      const normalized = String(row.name || '').trim().toLowerCase()
      if (normalized && seenNames.has(normalized)) problems.push({ index: i, label, field: 'name', reason: 'اسم مكرر داخل القائمة' })
      if (phone && seenPhones.has(phone)) problems.push({ index: i, label, field: 'phone', reason: 'رقم مكرر داخل القائمة', severity: 'warning' })
      if (guardianPhone && seenPhones.has(guardianPhone)) problems.push({ index: i, label, field: 'parent_phone', reason: 'رقم ولي الأمر مكرر داخل القائمة', severity: 'warning' })
      for (const num of [phone, guardianPhone].filter(Boolean)) {
        const existing = students.find((s) => (s.phone && s.phone === num) || (s.parent_phone && s.parent_phone === num))
        if (existing) problems.push({ index: i, label, field: phone === num ? 'phone' : 'parent_phone', reason: `الرقم مسجل للطالب ${existing.name}`, severity: 'warning' })
      }
      if (normalized) {
        const existingName = students.find((s) => s.name.trim().toLowerCase() === normalized)
        if (existingName) problems.push({ index: i, label, field: 'name', reason: `الاسم مسجل للطالب ${existingName.name}` })
      }
      if (normalized) seenNames.add(normalized)
      if (phone) seenPhones.add(phone)
      if (guardianPhone) seenPhones.add(guardianPhone)
    })
    return problems
  }, [])

  const bulkAddStudents = async (rows, onProgress) => {
    const problems = validateBulkRows(rows)
    // 44k: only real errors block the save — duplicate guardian phone rows
    // (severity 'warning') are committed like any other row.
    const blockingErrors = problems.filter((p) => p.severity !== 'warning')
    if (blockingErrors.length) return { ok: false, problems }
    const guardianPhoneWarnings = problems.filter((p) => p.severity === 'warning')
    const effectiveTeacherId = teacherIdRef.current
    const payload = rows.map((row) => ({
      teacher_id: effectiveTeacherId, code: generateStudentCode(),
      name: String(row.name).trim(), phone: String(row.phone || '').trim() || null,
      parent_phone: parentPhoneRef.current ? (String(row.parent_phone || '').trim() || null) : undefined,
      stage: row.stage || null, group_name: row.group || null,
      points: 0, warnings: 0, attendance_status: 'لم يرصد', hw_status: 'لم يرصد',
    }))
    const { data, error } = await supabase.from('students').insert(payload).select()
    if (error) { showToast(`تعذر حفظ الطلاب: ${error.message}`, 'error'); return { ok: false, problems: [] } }
    setStudents((prev) => [...prev, ...(data || [])])
    pushAction({
      type: 'bulk_add', description: `إضافة ${data.length} طالب`,
      undoFn: async () => {
        // PERF: one .in() delete instead of N sequential deletes.
        await supabase.from('students').delete().in('id', data.map((d) => d.id))
        setStudents((prev) => prev.filter((s) => !data.some((d) => d.id === s.id)))
      },
    })
    showToast(`تمت إضافة ${data.length} طالب`, 'success')
    if (guardianPhoneWarnings.length) {
      showToast(
        isArabicRef.current
          ? `تنبيه: ${guardianPhoneWarnings.length} ${guardianPhoneWarnings.length === 1 ? 'طالب' : 'طلاب'} بنفس رقم ولي الأمر — تم الحفظ عادي (أخوة لنفس الوالد)`
          : `Note: ${guardianPhoneWarnings.length} row(s) share a guardian phone — saved anyway (siblings)`,
        'warning', 6000,
      )
    }
    return { ok: true, students: data }
  }

  // ══════════════════════════ CALLING QUEUE (migration 068) ═════════════════
  // Dedicated calling queue — INDEPENDENT from the WhatsApp messaging queue
  // (separate table, separate statuses, no shared state). Its state lives
  // SERVER-SIDE (call_queue), so refresh / navigation / logout never lose it.
  // enqueueCalls resolves each student's available number (student phone OR
  // guardian phone — whichever exists via resolveContactPhone) and inserts
  // pending rows; the DB partial-unique index rejects a second LIVE row for
  // the same student, and the pre-check here gives the teacher exact counts.
  const enqueueCalls = async (studentList, { note, prefer = 'auto' } = {}) => {
    const isArabic = isArabicRef.current
    const list = (studentList || []).filter(Boolean)
    if (!callQueueRef.current) {
      showToast(isArabic ? 'قائمة الاتصال مش متاحة بعد — لازم تشغيل migration 068 الأول' : 'Calling queue is not available yet (migration 068 required)', 'error')
      return { ok: 0, skipped: list.length, failed: 0 }
    }
    if (!list.length) return { ok: 0, skipped: 0, failed: 0 }
    const effectiveTeacherId = teacherIdRef.current
    if (!effectiveTeacherId) {
      showToast(isArabic ? 'الحساب لسه بيتحمّل، حاول تاني' : 'Account is still loading; try again', 'error')
      return { ok: 0, skipped: 0, failed: list.length }
    }
    try {
      // Who is already LIVE (pending/in_progress)? ONE .in() round-trip.
      const ids = list.map((s) => s.id).filter(Boolean)
      let liveSet = new Set()
      if (ids.length) {
        const { data: liveRows, error: liveErr } = await supabase.from('call_queue')
          .select('student_id')
          .eq('teacher_id', effectiveTeacherId)
          .in('status', ['pending', 'in_progress'])
          .in('student_id', ids)
        if (liveErr) throw liveErr
        liveSet = new Set((liveRows || []).map((r) => r.student_id))
      }
      const { buildCallEnqueuePayload } = await import('../lib/callQueue')
      const { payload, skipped } = buildCallEnqueuePayload(list, liveSet, effectiveTeacherId, (s) => resolveContactPhone(s, prefer || 'auto'), note || null)
      if (!payload.length) {
        showToast(isArabic ? 'كل المحددين موجودين في القائمة أصلًا أو بلا رقم متاح' : 'Selection already queued or has no available number', 'info')
        return { ok: 0, skipped, failed: 0 }
      }
      const { error } = await supabase.from('call_queue').insert(payload)
      if (error) throw error
      showToast(
        isArabic
          ? `تمت إضافة ${payload.length} اتصال لقائمة الاتصال${skipped ? ` — تم تخطّي ${skipped}` : ''}`
          : `Added ${payload.length} call(s) to the queue${skipped ? `, skipped ${skipped}` : ''}`,
        'success',
      )
      return { ok: payload.length, skipped, failed: 0 }
    } catch (error) {
      console.error('enqueueCalls error:', error)
      showToast(isArabic ? `تعذر الإضافة لقائمة الاتصال: ${error?.message || ''}` : `Could not enqueue calls: ${error?.message || ''}`, 'error')
      return { ok: 0, skipped: 0, failed: list.length }
    }
  }

  // ══════════════════════════ BULK STUDENT OPERATIONS ════════════════════════
  // Batch semantics (bulk-actions round): ONE round-trip per operation via
  // .in('id', ids) — never per-student requests. Partial failures are counted
  // and reported honestly ("تم N / فشل M"), never silently swallowed.

  // Move selected students into one group. The group's stage is authoritative
  // (group determines stage — spec rule 2): when the caller passes the group's
  // stage, every moved student's stage is aligned to it in the SAME write so
  // no student ends up in a conflicting stage/group combination.
  const bulkAssignGroup = async (ids, groupName, groupStage) => {
    const isArabic = isArabicRef.current
    const idList = [...new Set(ids)].filter(Boolean)
    if (!idList.length || !groupName) return { ok: 0, failed: 0 }
    const prevRows = studentsRef.current.filter((s) => idList.includes(s.id))
    const patch = { group_name: groupName }
    if (groupStage) patch.stage = groupStage
    // Optimistic local patch first (server stays source of truth via reload path)
    setStudents((prev) => prev.map((s) => (idList.includes(s.id) ? { ...s, ...patch } : s)))
    try {
      const { error } = await supabase.from('students')
        .update({ ...patch, updated_at: new Date().toISOString() })
        .in('id', idList)
      if (error) throw error
      pushAction({
        type: 'bulk_assign_group', description: `نقل ${idList.length} طالب إلى ${groupName}`,
        undoFn: async () => {
          // Restore each student's previous stage/group in ONE transaction-ish loop
          await Promise.all(prevRows.map((p) => supabase.from('students')
            .update({ group_name: p.group_name, stage: p.stage, updated_at: new Date().toISOString() }).eq('id', p.id)))
          setStudents((prev) => prev.map((s) => {
            const p = prevRows.find((r) => r.id === s.id)
            return p ? { ...s, group_name: p.group_name, stage: p.stage } : s
          }))
        },
      })
      setUndoSnackbar({ visible: true, message: `نقل ${idList.length} طالب إلى ${groupName}` })
      return { ok: idList.length, failed: 0 }
    } catch (error) {
      // Roll back the optimistic patch, then resync from server state
      setStudents((prev) => prev.map((s) => {
        const p = prevRows.find((r) => r.id === s.id)
        return p ? { ...s, group_name: p.group_name, stage: p.stage } : s
      }))
      showToast(isArabic ? `تعذر نقل الطلاب: ${error.message || ''}` : `Could not move students: ${error.message || ''}`, 'error')
      return { ok: 0, failed: idList.length }
    }
  }

  // Delete multiple students — one batched delete; undo re-inserts all rows.
  const bulkDeleteStudents = async (students) => {
    const isArabic = isArabicRef.current
    const rows = (students || []).filter(Boolean)
    if (!rows.length) return { ok: 0, failed: 0 }
    const ids = rows.map((r) => r.id)
    const backups = rows.map((r) => ({ ...r }))
    setStudents((prev) => prev.filter((s) => !ids.includes(s.id)))
    const { error } = await supabase.from('students').delete().in('id', ids)
    if (error) {
      setStudents((prev) => [...prev, ...backups].sort((a, b) => String(a.created_at).localeCompare(String(b.created_at))))
      showToast(isArabic ? 'تعذر حذف الطلاب المحددين' : 'Could not delete the selected students', 'error')
      return { ok: 0, failed: rows.length }
    }
    pushAction({
      type: 'bulk_delete', description: `حذف ${rows.length} طالب`,
      undoFn: async () => {
        const restored = backups.map(({ id, ...rest }) => rest)
        const { data } = await supabase.from('students').insert(restored).select()
        if (data) setStudents((prev) => [...prev, ...data])
      },
    })
    setUndoSnackbar({ visible: true, message: `حذف ${rows.length} طالب` })
    return { ok: rows.length, failed: 0 }
  }

  const deleteStudent = async (student) => {
    const isArabic = isArabicRef.current
    const backup = { ...student }
    setStudents((prev) => prev.filter((s) => s.id !== student.id))
    const { error } = await supabase.from('students').delete().eq('id', student.id)
    if (error) {
      setStudents((prev) => [...prev, backup].sort((a, b) => String(a.created_at).localeCompare(String(b.created_at))))
      showToast(isArabic ? 'تعذر حذف الطالب' : 'Could not delete the student', 'error')
      return false
    }
    pushAction({
      type: 'student_delete', description: `حذف: ${student.name}`,
      undoFn: async () => {
        const { id, ...rest } = backup
        const { data } = await supabase.from('students').insert(rest).select().single()
        if (data) setStudents((prev) => [...prev, data])
      },
    })
    setUndoSnackbar({ visible: true, message: `حذف: ${student.name}` })
    return true
  }

  const addWarning = async (id) => {
    const s = studentsRef.current.find((x) => x.id === id); if (!s) return
    const isArabic = isArabicRef.current
    const newWarnings = (s.warnings || 0) + 1
    const newPoints = s.points - 5
    patchStudent(id, { warnings: newWarnings, points: newPoints }, { type: 'warning', description: `إنذار: ${s.name}` })
    try {
      await supabase.from('students').update({ warnings: newWarnings, points: newPoints, updated_at: new Date().toISOString() }).eq('id', id)
      await logAction(id, 'إنذار سلوكي (-5 نقاط)', -5)
      setUndoSnackbar({ visible: true, message: `إنذار: ${s.name}` })
    } catch {
      patchStudent(id, { warnings: s.warnings || 0, points: s.points })
      showToast(isArabic ? 'تعذر حفظ الإنذار' : 'Could not save the warning', 'error')
    }
  }

  const removeWarning = async (id) => {
    const s = studentsRef.current.find((x) => x.id === id); if (!s) return
    const isArabic = isArabicRef.current
    if (!s.warnings) { showToast(isArabic ? 'لا توجد إنذارات' : 'No warnings', 'info'); return }
    const newWarnings = s.warnings - 1
    const newPoints = s.points + 5
    patchStudent(id, { warnings: newWarnings, points: newPoints })
    try {
      await supabase.from('students').update({ warnings: newWarnings, points: newPoints, updated_at: new Date().toISOString() }).eq('id', id)
      await logAction(id, 'إزالة إنذار (+5 نقاط)', 5)
      showToast(isArabic ? 'تم إزالة الإنذار' : 'Warning removed', 'success')
    } catch {
      patchStudent(id, { warnings: s.warnings, points: s.points })
      showToast(isArabic ? 'تعذر إزالة الإنذار' : 'Could not remove the warning', 'error')
    }
  }

  // ══════════════════════════ EXAMS ═══════════════════════════════════════════
  const saveExam = async ({ title, sections, maxScorePerSection, records, lessonId }) => {
    if (isSavingRef.current) return false
    const effectiveTeacherId = teacherIdRef.current
    const isOnline = isOnlineRef.current
    const isArabic = isArabicRef.current
    setIsSaving(true)
    try {
      if (!isOnline) { showToast(tRef.current('no_internet_exam') || 'لا يوجد اتصال — تعذر حفظ الامتحان', 'error'); return false }
      const { data: exam, error: examErr } = await supabase.from('exams').insert({
        teacher_id: effectiveTeacherId, title, sections, max_score_per_section: maxScorePerSection, lesson_session_id: lessonId || null,
      }).select().single()
      if (examErr) throw examErr
      if (!exam) return false
      const passingMark = (maxScorePerSection * sections.length) / 2
      const students = studentsRef.current
      const studentPointDiffs = {}
      // PERF (performance round): the old loop did 3 SEQUENTIAL writes per
      // graded student (score insert → points update → log insert): a
      // 30-student exam took ~90 serialized round-trips. Now:
      //   1. ONE batched insert for all exam_scores rows
      //   2. ONE batched insert for all behavior_logs rows
      //   3. per-student points updates run in PARALLEL (points depend on the
      //      current per-student value; batching them needs a DB function,
      //      which is out of scope for a frontend-only change)
      const scoreRows = records.map((r) => ({
        teacher_id: effectiveTeacherId, exam_id: exam.id, student_id: r.studentId,
        lesson_session_id: lessonId || null, section_scores: r.sectionScores, total_score: r.total,
      }))
      const { error: scoresError } = await supabase.from('exam_scores').insert(scoreRows)
      if (scoresError) throw scoresError
      const logRows = []
      const pointsJobs = []
      for (const r of records) {
        const s = students.find((x) => x.id === r.studentId)
        const pointDiff = Math.round(r.total - passingMark)
        studentPointDiffs[r.studentId] = (studentPointDiffs[r.studentId] || 0) + pointDiff
        if (s) {
          const newPoints = s.points + pointDiff
          pointsJobs.push(
            supabase.from('students').update({ points: newPoints, updated_at: new Date().toISOString() }).eq('id', r.studentId)
              .then(({ error: pointsError }) => { if (pointsError) throw pointsError })
          )
          logRows.push({ teacher_id: effectiveTeacherId, student_id: r.studentId, note: `امتحان (${title}): الدرجة ${r.total} | تأثير النقاط: ${pointDiff > 0 ? '+' + pointDiff : pointDiff}`, points_delta: pointDiff })
          // Optimistic local patch — one combined state update for the whole class.
          setStudents((prev) => prev.map((st) => (st.id === r.studentId ? { ...st, points: newPoints } : st)))
        }
      }
      await Promise.all(pointsJobs)
      if (logRows.length) {
        const { error: logsError } = await supabase.from('behavior_logs').insert(logRows)
        if (logsError) console.warn('Exam behavior-log insert failed (scores already saved):', logsError.message)
      }
      pushAction({
        type: 'exam', description: `امتحان: ${title}`,
        undoFn: async () => {
          await supabase.from('exams').delete().eq('id', exam.id)
          await supabase.from('exam_scores').delete().eq('exam_id', exam.id)
          for (const [sid, diff] of Object.entries(studentPointDiffs)) {
            const s = studentsRef.current.find((x) => x.id === sid)
            if (s) await supabase.from('students').update({ points: s.points - diff }).eq('id', sid)
          }
          loadAll()
        },
      })
      setUndoSnackbar({ visible: true, message: `امتحان: ${title}` })
      // Targeted refresh (exams + scores only) — the realtime echo is
      // coalesced by the throttle inside refreshExamData.
      await refreshExamData({ immediate: true })
      return true
    } catch (err) {
      console.error('Save exam error:', err)
      showToast(tRef.current('exam_failed') || 'تعذر حفظ الامتحان', 'error')
      return false
    } finally { setIsSaving(false) }
  }

  // ══════════════════════════ STANDALONE EXAMS (الامتحانات المنفصلة) ═════════
  // امتحانات مستقلة عن الحصص تمامًا: اللي امتحن هو اللي حضر — اللي بيسجل
  // الدرجات يسجل علطول (upsert لكل طالب)، من غير حضور ولا ربط بحصة.
  const createStandaloneExam = async ({ title, exam_date, group_name, max_score, grade_scale, sections, records }) => {
    if (isSavingRef.current) return null
    const effectiveTeacherId = teacherIdRef.current
    const isArabic = isArabicRef.current
    const isOnline = isOnlineRef.current
    if (!isOnline) { showToast(isArabic ? 'لا يوجد اتصال — تعذر إنشاء الامتحان' : 'No connection — could not create the exam', 'error'); return null }
    setIsSaving(true)
    try {
      // وضع الأقسام (056): sections = [{name, max}] — الدرجة النهائية = مجموع الأقصيات
      const cleanSections = Array.isArray(sections)
        ? sections.map((s) => ({ name: String(s.name || '').trim(), max: Number(s.max) || 0 })).filter((s) => s.name && s.max > 0)
        : []
      const finalMax = cleanSections.length ? cleanSections.reduce((a, s) => a + s.max, 0) : (Number(max_score) || 100)
      const { data: exam, error: examErr } = await supabase.from('standalone_exams').insert({
        teacher_id: effectiveTeacherId,
        title: String(title).trim(),
        exam_date: exam_date || todayISO(),
        group_name: group_name || null,
        max_score: finalMax,
        sections: cleanSections,
        grade_scale: normalizeGradeScale(grade_scale),
        status: 'open',
      }).select().single()
      if (examErr) throw examErr
      if (!exam) return null
      if (Array.isArray(records) && records.length) {
        const { error: scoresError } = await supabase.from('standalone_exam_scores').insert(
          records.map((r) => ({
            teacher_id: effectiveTeacherId, exam_id: exam.id, student_id: r.studentId,
            score: Number(r.score) || 0,
            ...(cleanSections.length ? { section_scores: r.sectionScores ?? null } : {}),
          })),
        )
        if (scoresError) throw scoresError
      }
      setStandaloneExams((prev) => [{ ...exam, grade_scale: normalizeGradeScale(exam.grade_scale) }, ...prev])
      if (Array.isArray(records) && records.length) {
        setStandaloneExamScores((prev) => [...prev, ...records.map((r, i) => ({
          id: `temp-${exam.id}-${r.studentId}-${i}`, teacher_id: effectiveTeacherId, exam_id: exam.id,
          student_id: r.studentId, score: Number(r.score) || 0, version: 1,
          section_scores: cleanSections.length ? (r.sectionScores ?? null) : null,
          created_at: new Date().toISOString(), updated_at: new Date().toISOString(),
        }))])
      }
      pushAction({
        type: 'standalone_exam', description: `امتحان منفصل: ${exam.title}`,
        undoFn: async () => {
          await supabase.from('standalone_exams').delete().eq('id', exam.id)
          setStandaloneExams((prev) => prev.filter((e) => e.id !== exam.id))
          setStandaloneExamScores((prev) => prev.filter((s) => s.exam_id !== exam.id))
        },
      })
      setUndoSnackbar({ visible: true, message: `امتحان منفصل: ${exam.title}` })
      return exam
    } catch (err) {
      console.error('Create standalone exam error:', err)
      showToast(`${isArabic ? 'تعذر إنشاء الامتحان' : 'Could not create the exam'}${err?.message && !/permission|row-level|stack/i.test(err.message) ? `: ${err.message}` : ''}`, 'error')
      return null
    } finally { setIsSaving(false) }
  }

  // رصد/تعديل درجة طالب — RPC محمي بالتزامن (056): version + تدقيق + أقسام.
  // الوضع القديم (بدون أقسام): p_score. وضع الأقسام: p_section_scores [رقم|null].
  // تضارب التزامن → toast + تحديث من السيرفر (لا يُكتب فوق تعديل جهاز آخر).
  const saveStandaloneScore = async (exam, studentId, score, sectionScores = null) => {
    const effectiveTeacherId = teacherIdRef.current
    const isArabic = isArabicRef.current
    const isOnline = isOnlineRef.current
    const hasSections = Array.isArray(exam?.sections) && exam.sections.length > 0
    const value = Math.max(0, Number(score) || 0)
    const existing = standaloneExamScoresRef.current.find((r) => r.exam_id === exam.id && r.student_id === studentId)
    const expectedVersion = existing && !String(existing.id || '').startsWith('temp-') ? (existing.version ?? null) : null
    // OPTIMISTIC: الصف يتحدث فورًا محليًا — الشبكة بتلحق بعد كده
    const tempId = existing?.id || `temp-${exam.id}-${studentId}`
    const optimisticRow = { id: tempId, teacher_id: effectiveTeacherId, exam_id: exam.id, student_id: studentId,
      score: hasSections ? (sectionScores || []).filter((v) => v != null).reduce((a, b) => a + (Number(b) || 0), 0) : value,
      section_scores: hasSections ? sectionScores : (existing?.section_scores ?? null),
      version: existing?.version || 1,
      created_at: existing?.created_at || new Date().toISOString(), updated_at: new Date().toISOString() }
    setStandaloneExamScores((prev) => {
      const idx = prev.findIndex((r) => r.exam_id === exam.id && r.student_id === studentId)
      if (idx === -1) return [...prev, optimisticRow]
      const next = [...prev]; next[idx] = { ...next[idx], ...optimisticRow, id: next[idx].id }
      return next
    })
    if (!isOnline) { showToast(isArabic ? 'أنت غير متصل — الدرجة اتحفظت محليًا وستُزامن عند الاتصال' : 'Offline — score queued for sync', 'info'); return true }
    try {
      // RPC محمي بالتزامن (migration 056) — يحفظ + يسجل في سجل التدقيق + يرفض القديم
      const { data, error } = await supabase.rpc('save_standalone_score', {
        p_exam_id: exam.id,
        p_student_id: studentId,
        p_score: hasSections ? null : value,
        p_section_scores: hasSections ? (sectionScores || []) : null,
        p_expected_score_version: expectedVersion,
        p_reason: null,
      })
      if (error) throw error
      if (data) {
        setStandaloneExamScores((prev) => {
          const idx = prev.findIndex((r) => r.exam_id === exam.id && r.student_id === studentId)
          if (idx === -1) return [...prev, data]
          const next = [...prev]; next[idx] = { ...next[idx], ...data, id: next[idx].id.startsWith('temp-') ? data.id : next[idx].id }
          return next
        })
      }
      return true
    } catch (err) {
      console.error('Save standalone score error:', err)
      // rollback to previous value
      setStandaloneExamScores((prev) => {
        const idx = prev.findIndex((r) => r.exam_id === exam.id && r.student_id === studentId)
        if (idx === -1) return existing ? [...prev, existing] : prev.filter((r) => r.id !== tempId)
        const next = [...prev]; if (existing) next[idx] = existing; return next
      })
      if (/version_conflict/i.test(err?.message || '')) {
        showToast(isArabic ? 'الدرجة اتعدلت من جهاز تاني — تم تحديث أحدث نسخة' : 'Score changed on another device — refreshed to the latest', 'info')
        refreshStandaloneExams()
      } else {
        showToast(isArabic ? 'تعذر حفظ الدرجة — حاول تاني' : 'Could not save the score — try again', 'error')
      }
      return false
    }
  }

  const updateStandaloneExam = async (exam, patch) => {
    const isArabic = isArabicRef.current
    const isOnline = isOnlineRef.current
    if (!isOnline) { showToast(isArabic ? 'لا يوجد اتصال — تعذر حفظ التعديل' : 'No connection — could not save changes', 'error'); return false }
    const prevExam = exam
    // أفضل محليًا ثم RPC محمي بالتزامن (056) — تضارب → تحديث من السيرفر
    setStandaloneExams((prev) => prev.map((e) => (e.id === exam.id ? { ...e, ...patch } : e)))
    try {
      const { data, error } = await supabase.rpc('update_standalone_exam', {
        p_exam_id: exam.id,
        p_expected_version: exam.version ?? null,
        p_patch: patch,
        p_reason: null,
      })
      if (error) throw error
      const saved = data?.exam
      if (saved) {
        setStandaloneExams((prev) => prev.map((e) => (e.id === exam.id ? { ...saved, grade_scale: normalizeGradeScale(saved.grade_scale) } : e)))
      }
      pushAction({
        type: 'standalone_exam_edit', description: `تعديل امتحان: ${exam.title}`,
        undoFn: async () => {
          await supabase.rpc('update_standalone_exam', {
            p_exam_id: exam.id, p_expected_version: null,
            p_patch: {
              title: prevExam.title, exam_date: prevExam.exam_date, group_name: prevExam.group_name,
              max_score: prevExam.max_score, grade_scale: normalizeGradeScale(prevExam.grade_scale),
              sections: prevExam.sections || [], status: prevExam.status,
            }, p_reason: null,
          })
          setStandaloneExams((prev) => prev.map((e) => (e.id === exam.id ? { ...e, ...prevExam } : e)))
        },
      })
      return true
    } catch (err) {
      console.error('Update standalone exam error:', err)
      if (/version_conflict/i.test(err?.message || '')) {
        showToast(isArabic ? 'الامتحان اتعدل من جهاز تاني — تم تحديث أحدث نسخة' : 'Exam changed on another device — refreshed to the latest', 'info')
        refreshStandaloneExams()
      } else {
        setStandaloneExams((prev) => prev.map((e) => (e.id === exam.id ? prevExam : e)))
        showToast(isArabic ? 'تعذر حفظ التعديل' : 'Could not save changes', 'error')
      }
      return false
    }
  }

  // إلغاء درجة طالب (056): الطالب يرجع «لم يمتحن» + التدقيق يسجل الإلغاء والقيم القديمة
  const ungradeStandaloneStudent = async (exam, studentId) => {
    const isArabic = isArabicRef.current
    const backup = standaloneExamScoresRef.current.find((r) => r.exam_id === exam.id && r.student_id === studentId)
    if (!backup) return true
    setStandaloneExamScores((prev) => prev.filter((r) => !(r.exam_id === exam.id && r.student_id === studentId)))
    try {
      const { error } = await supabase.rpc('ungrade_standalone_student', { p_exam_id: exam.id, p_student_id: studentId, p_reason: null })
      if (error) throw error
      return true
    } catch (err) {
      console.error('Ungrade error:', err)
      setStandaloneExamScores((prev) => [...prev, backup])
      showToast(isArabic ? 'تعذر إلغاء الدرجة — حاول تاني' : 'Could not ungrade — try again', 'error')
      return false
    }
  }

  const deleteStandaloneExam = async (exam) => {
    const isArabic = isArabicRef.current
    const backup = exam
    const backupScores = standaloneExamScoresRef.current.filter((s) => s.exam_id === exam.id)
    setStandaloneExams((prev) => prev.filter((e) => e.id !== exam.id))
    setStandaloneExamScores((prev) => prev.filter((s) => s.exam_id !== exam.id))
    const { error } = await supabase.from('standalone_exams').delete().eq('id', exam.id).eq('teacher_id', teacherIdRef.current)
    if (error) {
      setStandaloneExams((prev) => [backup, ...prev])
      setStandaloneExamScores((prev) => [...prev, ...backupScores])
      showToast(isArabic ? 'تعذر حذف الامتحان' : 'Could not delete the exam', 'error')
      return false
    }
    pushAction({
      type: 'standalone_exam_delete', description: `حذف امتحان: ${exam.title}`,
      undoFn: async () => {
        const { id, ...rest } = backup
        const { data } = await supabase.from('standalone_exams').insert(rest).select().single()
        if (data && backupScores.length) {
          await supabase.from('standalone_exam_scores').insert(backupScores.map(({ id: sid, ...sr }) => ({ ...sr, exam_id: data.id })))
        }
        await refreshStandaloneExams()
      },
    })
    setUndoSnackbar({ visible: true, message: `حذف امتحان: ${exam.title}` })
    return true
  }

  // ══════════════ HOMEWORK TASKS (الواجبات التفاعلية — 056) ══════════════
  // واجب بأسئلة اختيار إجابة (MCQ): المدرس يبنيه، الطالب يحله من البوابة،
  // التصحيح سيرفر-آثوريتيتف عبر submit_homework_task_answers. ملفات لاحقًا.
  const refreshHomework = useCallback(async () => {
    const tid = teacherIdRef.current
    if (!tid) return
    const [tasksR, subsR] = await Promise.all([
      supabase.from('homework_tasks').select('*').eq('teacher_id', tid).order('created_at', { ascending: false }).limit(200),
      supabase.from('homework_submissions').select('*').eq('teacher_id', tid).order('submitted_at', { ascending: false }).limit(800),
    ])
    setHomeworkTasks(tasksR.data ?? [])
    setHomeworkSubmissions(subsR.data ?? [])
  }, [])

  const createHomeworkTask = async ({ title, description, group_name, due_date, questions }) => {
    const isArabic = isArabicRef.current
    const isOnline = isOnlineRef.current
    if (!isOnline) { showToast(isArabic ? 'لا يوجد اتصال — تعذر إنشاء الواجب' : 'No connection — could not create homework', 'error'); return null }
    if (isSavingRef.current) return null
    setIsSaving(true)
    try {
      const clean = (questions || []).map((q) => ({
        text: String(q.text || '').trim(),
        choices: (q.choices || []).map((c) => String(c || '').trim()).filter(Boolean),
        correct: Number(q.correct) || 0,
        marks: Math.max(Number(q.marks) || 1, 0),
      })).filter((q) => q.choices.length >= 2) // 058: نص السؤال اختياري (الواجب ممكن يكون في الكتاب)
      const maxScore = clean.reduce((a, q) => a + q.marks, 0)
      const { data, error } = await supabase.from('homework_tasks').insert({
        teacher_id: teacherIdRef.current,
        title: String(title || '').trim(),
        description: String(description || '').trim() || null,
        group_name: group_name || null,
        due_date: due_date || null,
        questions: clean.length ? clean : null,
        max_score: maxScore,
        status: 'published',
      }).select().single()
      if (error) throw error
      setHomeworkTasks((prev) => [data, ...prev])
      return data
    } catch (err) {
      console.error('Create homework task error:', err)
      showToast(isArabic ? 'تعذر إنشاء الواجب' : 'Could not create homework', 'error')
      return null
    } finally { setIsSaving(false) }
  }

  // TASK44d: تعديل واجب قبل ما حد يحله — نسخة تحديث من مسار الإنشاء
  const updateHomeworkTask = async (task, { title, description, group_name, due_date, questions, video_url }) => {
    const isArabic = isArabicRef.current
    const backup = task
    try {
      const clean = (questions || []).map((q) => ({
        text: String(q.text || '').trim(),
        choices: (q.choices || []).map((c) => String(c || '').trim()).filter(Boolean),
        correct: Number(q.correct) || 0,
        marks: Math.max(Number(q.marks) || 1, 0),
      })).filter((q) => q.choices.length >= 2)
      const maxScore = clean.reduce((a, q) => a + q.marks, 0)
      const patch = {
        title: String(title || '').trim(),
        description: String(description || '').trim() || null,
        group_name: group_name || null,
        due_date: due_date || null,
        questions: clean.length ? clean : null,
        max_score: maxScore,
        video_url: String(video_url || '').trim() || null,
      }
      const { data, error } = await supabase.from('homework_tasks')
        .update(patch)
        .eq('id', task.id)
        .eq('teacher_id', teacherIdRef.current)
        .select().single()
      if (error) throw error
      setHomeworkTasks((p) => p.map((t) => (t.id === task.id ? data : t)))
      showToast(isArabic ? 'اتحدّث الواجب ✓' : 'Homework updated', 'success')
      return data
    } catch (err) {
      console.error('Update homework task error:', err)
      setHomeworkTasks((p) => p.map((t) => (t.id === backup.id ? backup : t)))
      showToast(isArabic ? 'تعذر تحديث الواجب' : 'Could not update homework', 'error')
      return null
    }
  }

  const setHomeworkTaskStatus = async (task, status) => {
    const isArabic = isArabicRef.current
    const prev = task
    setHomeworkTasks((p) => p.map((t) => (t.id === task.id ? { ...t, status } : t)))
    try {
      const { error } = await supabase.from('homework_tasks').update({ status }).eq('id', task.id).eq('teacher_id', teacherIdRef.current)
      if (error) throw error
      return true
    } catch (err) {
      console.error('Homework status error:', err)
      setHomeworkTasks((p) => p.map((t) => (t.id === prev.id ? prev : t)))
      showToast(isArabic ? 'تعذر تحديث حالة الواجب' : 'Could not update homework', 'error')
      return false
    }
  }

  const deleteHomeworkTask = async (task) => {
    const isArabic = isArabicRef.current
    const backup = task
    const backupSubs = homeworkSubmissionsRef.current.filter((s) => s.task_id === task.id)
    setHomeworkTasks((p) => p.filter((t) => t.id !== task.id))
    setHomeworkSubmissions((p) => p.filter((s) => s.task_id !== task.id))
    try {
      const { error } = await supabase.from('homework_tasks').delete().eq('id', task.id).eq('teacher_id', teacherIdRef.current)
      if (error) throw error
      showToast(isArabic ? `حُذف واجب «${task.title}»` : `Homework deleted`, 'success')
      return true
    } catch (err) {
      console.error('Delete homework error:', err)
      setHomeworkTasks((p) => [backup, ...p])
      setHomeworkSubmissions((p) => [...p, ...backupSubs])
      showToast(isArabic ? 'تعذر حذف الواجب' : 'Could not delete homework', 'error')
      return false
    }
  }

  // ════════════════════ الامتحانات الأونلاين (057) ════════════════════
  // مؤقت سيرفر-آثوريتيتف: الـ deadline بيتحسب على السيرفر عند بدء المحاولة،
  // والتصحيح سيرفر-آثوريتيتف في submit_online_exam. المدرس هنا: إنشاء/فتح/إغلاق/
  // حذف + إعادة تعيين محاولة طالب (حذف الصف → الطالب يبدأ من الأول).
  const refreshOnlineExams = useCallback(async () => {
    const tid = teacherIdRef.current
    if (!tid) return
    const [eR, aR] = await Promise.all([
      supabase.from('online_exams').select('*').eq('teacher_id', tid).order('created_at', { ascending: false }).limit(200),
      supabase.from('online_exam_attempts').select('*').eq('teacher_id', tid).order('started_at', { ascending: false }).limit(1000),
    ])
    if (!eR.error) setOnlineExams(eR.data ?? [])
    if (!aR.error) setOnlineExamAttempts(aR.data ?? [])
  }, [])

  const createOnlineExam = async ({ title, instructions, group_name, status, opens_at, closes_at, duration_minutes, questions, shuffle_questions }) => {
    const isArabic = isArabicRef.current
    const isOnline = isOnlineRef.current
    if (!isOnline) { showToast(isArabic ? 'لا يوجد اتصال — تعذر إنشاء الامتحان' : 'No connection — could not create the exam', 'error'); return null }
    if (isSavingRef.current) return null
    setIsSaving(true)
    try {
      const clean = (questions || []).map((q) => ({
        text: String(q.text || '').trim(),
        choices: (q.choices || []).map((c) => String(c || '').trim()).filter(Boolean),
        correct: Number(q.correct) || 0,
        marks: Math.max(Number(q.marks) || 1, 0),
      })).filter((q) => q.text && q.choices.length >= 2)
      const { data, error } = await supabase.from('online_exams').insert({
        teacher_id: teacherIdRef.current,
        title: String(title || '').trim(),
        instructions: String(instructions || '').trim() || null,
        group_name: group_name || null,
        status: status || 'open',
        opens_at: opens_at || null,
        closes_at: closes_at || null,
        duration_minutes: Math.min(Math.max(Math.round(Number(duration_minutes) || 30), 1), 300),
        questions: clean,
        shuffle_questions: !!shuffle_questions,
      }).select().single()
      if (error) throw error
      setOnlineExams((prev) => [data, ...prev])
      showToast(isArabic ? `اتنشأ امتحان «${data.title}» (${data.question_count} سؤال)` : `Exam created (${data.question_count} questions)`, 'success')
      return data
    } catch (err) {
      console.error('Create online exam error:', err)
      const code = String(err?.message || '')
      const msg = code.includes('attempts_in_progress')
        ? (isArabic ? 'فيه محاولات جارية — ممنوع تعديل الأسئلة دلوقتي' : 'Attempts in progress — questions are locked')
        : code.includes('invalid_questions') || code.includes('too_many_questions') || code.includes('title_required')
          ? (isArabic ? 'بيانات الأسئلة غير صالحة' : 'Invalid question data')
          : (isArabic ? 'تعذر إنشاء الامتحان' : 'Could not create the exam')
      showToast(msg, 'error')
      return null
    } finally { setIsSaving(false) }
  }

  const setOnlineExamStatus = async (exam, status) => {
    const isArabic = isArabicRef.current
    const prev = exam
    setOnlineExams((p) => p.map((e) => (e.id === exam.id ? { ...e, status } : e)))
    try {
      const { error } = await supabase.from('online_exams').update({ status }).eq('id', exam.id).eq('teacher_id', teacherIdRef.current)
      if (error) throw error
      return true
    } catch (err) {
      console.error('Online exam status error:', err)
      setOnlineExams((p) => p.map((e) => (e.id === prev.id ? prev : e)))
      showToast(isArabic ? 'تعذر تحديث حالة الامتحان' : 'Could not update the exam', 'error')
      return false
    }
  }

  const deleteOnlineExam = async (exam) => {
    const isArabic = isArabicRef.current
    const backup = exam
    const backupAttempts = onlineExamAttemptsRef.current.filter((a) => a.exam_id === exam.id)
    setOnlineExams((p) => p.filter((e) => e.id !== exam.id))
    setOnlineExamAttempts((p) => p.filter((a) => a.exam_id !== exam.id))
    try {
      const { error } = await supabase.from('online_exams').delete().eq('id', exam.id).eq('teacher_id', teacherIdRef.current)
      if (error) throw error
      showToast(isArabic ? `اتحذف امتحان «${exam.title}»` : 'Exam deleted', 'success')
      return true
    } catch (err) {
      console.error('Delete online exam error:', err)
      setOnlineExams((p) => [backup, ...p])
      setOnlineExamAttempts((p) => [...p, ...backupAttempts])
      showToast(isArabic ? 'تعذر حذف الامتحان' : 'Could not delete the exam', 'error')
      return false
    }
  }

  const resetOnlineExamAttempt = async (attempt) => {
    const isArabic = isArabicRef.current
    const backup = attempt
    setOnlineExamAttempts((p) => p.filter((a) => a.id !== attempt.id))
    try {
      const { error } = await supabase.from('online_exam_attempts').delete().eq('id', attempt.id).eq('teacher_id', teacherIdRef.current)
      if (error) throw error
      return true
    } catch (err) {
      console.error('Reset online exam attempt error:', err)
      setOnlineExamAttempts((p) => [backup, ...p])
      showToast(isArabic ? 'تعذر إعادة تعيين المحاولة' : 'Could not reset the attempt', 'error')
      return false
    }
  }

  // ══════════════════════════ UNDO/REDO BRIDGE ════════════════════════════════
  const handleUndo = async () => {
    const result = await undoLast()
    refreshUndo()
    if (result.undone) { showToast(`${tRef.current('undo_done') || 'تم التراجع عن'} ${result.description}`, 'info'); setCanRedoState(getRedoCount() > 0); loadAll() }
    else showToast(tRef.current('nothing_to_undo') || 'لا يوجد ما يتم التراجع عنه', 'info')
  }
  const handleRedo = async () => {
    const result = await redoLast()
    refreshUndo()
    if (result.redone) { showToast(`${tRef.current('redo_done') || 'تم الإعادة'} ${result.description}`, 'info'); setCanRedoState(getRedoCount() > 0); loadAll() }
    else showToast(tRef.current('nothing_to_redo') || 'لا يوجد ما يتم إعادته', 'info')
  }
  const handleHistoryRestore = async (id) => {
    const result = await undoById(id)
    if (result.undone) { showToast(`${tRef.current('undo_done') || 'تم التراجع عن'} ${result.description}`, 'info'); loadAll() }
    else showToast(tRef.current('undo_failed') || 'تعذر التراجع', 'error')
  }

  const syncPendingSaves = async () => {
    setSaveStatus('saving')
    try {
      await syncQueue(supabase, showToast)
      setSaveStatus('saved'); setLastSavedAt(new Date()); refreshUndo()
    } catch (error) {
      console.error('Sync pending saves error:', error)
      setSaveStatus('error')
      showToast(isArabic ? 'تعذر مزامنة الحفظ المعلّق. حاول مرة أخرى.' : 'Could not sync pending saves. Try again.', 'error')
    }
  }

  // ══════════════════════════ GROUPS CRUD ═════════════════════════════════════
  // Task 66 (مجموعة بمعادين): slots = قائمة مواعيد [{ day, time }] بأيام
  // مختلفة — التوقيع القديم (day/time مفرد) يتحول تلقائيًا لموعد واحد.
  // group_meta يخزن الموعد الأساسي (الأول) للتوافق، وgroup_schedule يحمل الكل.
  const normalizeSlots = (slots, day, time) => (Array.isArray(slots) && slots.length ? slots : [{ day, time }])
    .map((s) => ({ day: Number(s?.day), time: String(s?.time || '').trim() }))
    .filter((s) => Number.isInteger(s.day) && s.day >= 0 && s.day <= 6 && s.time)

  const addGroup = async ({ name, stage, day, time, slots }) => {
    const groups = settingsRef.current?.groups || []
    const groupMeta = settingsRef.current?.group_meta || {}
    const isArabic = isArabicRef.current
    const normalized = normalizeSlots(slots, day, time)
    if (!name || !stage || !normalized.length) { showToast(isArabic ? 'أدخل اسم المجموعة والمرحلة وموعدًا واحدًا على الأقل' : 'Enter group name, stage and at least one slot', 'error'); return false }
    const weekDays = normalized.map((s) => s.day)
    if (new Set(weekDays).size !== weekDays.length) { showToast(isArabic ? 'كل موعد لازم يكون في يوم مختلف للمجموعة الواحدة' : 'Each slot needs a different weekday', 'error'); return false }
    if (groups.includes(name)) { showToast(isArabic ? 'المجموعة موجودة بالفعل' : 'Group already exists', 'error'); return false }
    const previousSettings = { groups: [...groups], group_meta: { ...groupMeta } }
    const nextSettings = { groups: [...groups, name], group_meta: { ...groupMeta, [name]: { stage, day: normalized[0].day, time: normalized[0].time } } }
    const settingsResult = await updateSettingsRef.current(nextSettings)
    if (settingsResult?.error) { showToast(`${isArabic ? 'فشل حفظ المجموعة: ' : 'Could not save group: '}${settingsResult.error.message || ''}`, 'error'); return false }
    const { data: scheduleRows, error: scheduleError } = await supabase.from('group_schedule')
      .insert(normalized.map((s) => ({ teacher_id: teacherIdRef.current, group_name: name, weekday: s.day, lesson_time: s.time })))
      .select('id, group_name, weekday, lesson_time')
    if (scheduleError || !scheduleRows || scheduleRows.length !== normalized.length) {
      await updateSettingsRef.current(previousSettings)
      showToast(isArabic ? 'فشل حفظ مواعيد المجموعة، تم التراجع عن الإضافة' : 'Could not save the schedule; group addition was rolled back', 'error')
      return false
    }
    await loadAll()
    refreshTodayGroups()
    showToast(isArabic ? `تمت إضافة المجموعة وحفظ ${normalized.length > 1 ? `${normalized.length} مواعيدها` : 'موعدها'}` : 'Group and schedule saved', 'success')
    return true
  }

  const updateGroup = async (groupName, { stage, day, time, slots }) => {
    const groupMeta = settingsRef.current?.group_meta || {}
    const isArabic = isArabicRef.current
    const normalized = normalizeSlots(slots, day, time)
    if (!stage || !normalized.length) { showToast(isArabic ? 'أكمل بيانات المجموعة' : 'Complete the group details', 'error'); return false }
    const weekDays = normalized.map((s) => s.day)
    if (new Set(weekDays).size !== weekDays.length) { showToast(isArabic ? 'كل موعد لازم يكون في يوم مختلف للمجموعة الواحدة' : 'Each slot needs a different weekday', 'error'); return false }
    const previousMeta = { ...groupMeta }
    const nextMeta = { ...groupMeta, [groupName]: { stage, day: normalized[0].day, time: normalized[0].time } }
    try {
      const settingsResult = await updateSettingsRef.current({ group_meta: nextMeta })
      if (settingsResult?.error) throw settingsResult.error
      const { data: existing } = await supabase.from('group_schedule')
        .select('weekday, lesson_time').eq('teacher_id', teacherIdRef.current).eq('group_name', groupName)
      const del = await supabase.from('group_schedule').delete().eq('teacher_id', teacherIdRef.current).eq('group_name', groupName)
      if (del.error) throw del.error
      const ins = await supabase.from('group_schedule')
        .insert(normalized.map((s) => ({ teacher_id: teacherIdRef.current, group_name: groupName, weekday: s.day, lesson_time: s.time })))
      if (ins.error) {
        // تراجع كامل: أعِد الصفوف القديمة ثم الميتا القديمة
        if (existing?.length) await supabase.from('group_schedule')
          .insert(existing.map((r) => ({ teacher_id: teacherIdRef.current, group_name: groupName, weekday: r.weekday, lesson_time: r.lesson_time })))
        throw ins.error
      }
      showToast(isArabic ? `تم تحديث المجموعة و${normalized.length > 1 ? `${normalized.length} مواعيدها` : 'موعدها'}` : 'Group schedule updated', 'success')
      return true
    } catch (error) {
      await updateSettingsRef.current({ group_meta: previousMeta })
      showToast(isArabic ? `تعذر تحديث المجموعة: ${error.message || ''}` : `Could not update group: ${error.message || ''}`, 'error')
      return false
    }
  }

  // Full rename (teacher request: edit groups from Settings): renaming a
  // group must propagate everywhere the name is the KEY — teacher_settings
  // (groups array + group_meta), group_schedule rows, and every student's
  // group_name. Each leg reports its own failure; settings rollback if a
  // later leg fails so the workspace never ends up half-renamed.
  const renameGroup = async (oldName, newName) => {
    const isArabic = isArabicRef.current
    const name = String(newName || '').trim()
    if (!oldName || !name || name === oldName) return false
    const groups = settingsRef.current?.groups || []
    const groupMeta = settingsRef.current?.group_meta || {}
    if (groups.includes(name)) { showToast(isArabic ? 'يوجد بالفعل مجموعة بهذا الاسم' : 'A group with this name already exists', 'error'); return false }
    const previousSettings = { groups: [...groups], group_meta: { ...groupMeta } }
    const nextGroups = groups.map((g) => (g === oldName ? name : g))
    const nextMeta = { ...groupMeta }
    if (nextMeta[oldName]) { nextMeta[name] = nextMeta[oldName]; delete nextMeta[oldName] }
    const settingsResult = await updateSettingsRef.current({ groups: nextGroups, group_meta: nextMeta })
    if (settingsResult?.error) { showToast(`${isArabic ? 'فشل تعديل اسم المجموعة: ' : 'Could not rename the group: '}${settingsResult.error.message || ''}`, 'error'); return false }
    const { error: scheduleError } = await supabase.from('group_schedule')
      .update({ group_name: name }).eq('teacher_id', teacherIdRef.current).eq('group_name', oldName)
    if (scheduleError) {
      await updateSettingsRef.current(previousSettings)
      showToast(isArabic ? 'فشل تحديث مواعيد المجموعة، تم التراجع' : 'Could not update the schedule; rename rolled back', 'error')
      return false
    }
    // Multi-group students may hold the old name inside extra_groups — the
    // rename must reach those arrays too (per-row, arrays can't be bulk-updated).
    const renamedExtras = []
    let extrasError = null
    if (multiGroupRef.current) {
      const affected = studentsRef.current.filter((s) => Array.isArray(s.extra_groups) && s.extra_groups.includes(oldName))
      for (const st of affected) {
        const nextExtra = st.extra_groups.map((g) => (g === oldName ? name : g))
        const { error } = await supabase.from('students').update({ extra_groups: nextExtra, updated_at: new Date().toISOString() }).eq('id', st.id)
        if (error) { extrasError = error; break }
        renamedExtras.push({ id: st.id, extra_groups: st.extra_groups })
      }
    }
    if (extrasError) {
      await updateSettingsRef.current(previousSettings)
      await supabase.from('group_schedule').update({ group_name: oldName }).eq('teacher_id', teacherIdRef.current).eq('group_name', name)
      showToast(isArabic ? `فشل تحديث مجموعات الطلاب الإضافية، تم التراجع: ${extrasError.message || ''}` : 'Could not update students extra groups; rename rolled back', 'error')
      return false
    }
    const { error: studentsError } = await supabase.from('students')
      .update({ group_name: name, updated_at: new Date().toISOString() })
      .eq('teacher_id', teacherIdRef.current).eq('group_name', oldName)
    if (studentsError) {
      await updateSettingsRef.current(previousSettings)
      await supabase.from('group_schedule').update({ group_name: oldName }).eq('teacher_id', teacherIdRef.current).eq('group_name', name)
      for (const row of renamedExtras) await supabase.from('students').update({ extra_groups: row.extra_groups }).eq('id', row.id)
      showToast(isArabic ? 'فشل تحديث طلاب المجموعة، تم التراجع' : 'Could not update the students; rename rolled back', 'error')
      return false
    }
    await loadAll()
    refreshTodayGroups()
    showToast(isArabic ? `تم إعادة تسمية المجموعة إلى «${name}» وتحديث طلابها ومواعيدها` : `Group renamed to "${name}" — students and schedule updated`, 'success')
    return true
  }

  const deleteGroup = async (groupName) => {
    const groups = settingsRef.current?.groups || []
    const groupMeta = settingsRef.current?.group_meta || {}
    const isArabic = isArabicRef.current
    const previousSettings = { groups: [...groups], group_meta: { ...groupMeta } }
    const nextMeta = { ...groupMeta }; delete nextMeta[groupName]
    const settingsResult = await updateSettingsRef.current({ groups: groups.filter((g) => g !== groupName), group_meta: nextMeta })
    if (settingsResult?.error) { showToast(isArabic ? 'فشل حذف المجموعة من الإعدادات' : 'Could not remove the group from settings', 'error'); return false }
    const { error: scheduleError } = await supabase.from('group_schedule').delete().eq('teacher_id', teacherIdRef.current).eq('group_name', groupName)
    if (scheduleError) {
      await updateSettingsRef.current(previousSettings)
      showToast(isArabic ? 'فشل حذف موعد المجموعة، تم التراجع عن الحذف' : 'Could not delete the schedule; deletion was rolled back', 'error')
      return false
    }
    // Multi-group students lose the deleted group from their extra list
    // (best-effort; primary group_name keeps the legacy orphan behavior).
    try {
      if (multiGroupRef.current) {
        const affected = studentsRef.current.filter((s) => Array.isArray(s.extra_groups) && s.extra_groups.includes(groupName))
        for (const st of affected) {
          await supabase.from('students').update({ extra_groups: st.extra_groups.filter((g) => g !== groupName), updated_at: new Date().toISOString() }).eq('id', st.id)
        }
      }
    } catch (err) { console.warn('deleteGroup extra_groups cleanup:', err) }
    await loadAll()
    refreshTodayGroups()
    showToast(isArabic ? 'تم حذف المجموعة من الحصص' : 'Group removed from sessions', 'success')
    return true
  }

  // ══════════════════ LESSON EXTRA DATES (065 — معادين للحصة) ══════════════════
  // نفس الدرس بيتلقى في أكثر من موعد: extra_dates قائمة تواريخ إضافية تظهر فيها
  // الحصة نفسها على الشاشة الرئيسية — الحضور والدرجات مشتركة (صف واحد لكل
  // طالب × حصة). ترتيب القائمة تصاعدي، ومفيش تكرار ولا معاد = المعاد الأساسي.
  const updateLessonExtraDates = async (lessonId, extraDates) => {
    const lesson = lessonSessionsRef.current.find((l) => l.id === lessonId)
    if (!lesson) return false
    const isArabic = isArabicRef.current
    const clean = [...new Set((Array.isArray(extraDates) ? extraDates : [])
      .map((d) => String(d).trim()).filter(Boolean))].sort()
    if (clean.includes(lesson.session_date)) {
      showToast(isArabic ? 'المعاد الأساسي لا يمكن أن يكون معادًا إضافيًا' : 'The primary date cannot be an extra date', 'error')
      return false
    }
    const prev = Array.isArray(lesson.extra_dates) ? [...lesson.extra_dates] : []
    const apply = async (dates) => {
      const { error } = await supabase.from('lesson_sessions')
        .update({ extra_dates: dates, updated_at: new Date().toISOString() })
        .eq('id', lessonId).eq('teacher_id', teacherIdRef.current)
      if (error) throw error
      setLessonSessions((items) => items.map((l) => (l.id === lessonId ? { ...l, extra_dates: dates } : l)))
    }
    setLessonSessions((items) => items.map((l) => (l.id === lessonId ? { ...l, extra_dates: clean } : l)))
    try {
      await apply(clean)
      pushAction({
        type: 'lesson_dates', description: 'تعديل معادين الحصة',
        undoFn: async () => { await apply(prev) },
        redoFn: async () => { await apply(clean) },
      })
      showToast(isArabic ? 'تم تحديث معادين الحصة ✓' : 'Session dates updated', 'success')
      return true
    } catch (error) {
      setLessonSessions((items) => items.map((l) => (l.id === lessonId ? { ...l, extra_dates: prev } : l)))
      console.error('Update lesson extra dates error:', error)
      showToast(isArabic ? `تعذر تحديث المواعيد: ${error?.message || ''}` : `Could not update dates: ${error?.message || ''}`, 'error')
      return false
    }
  }

  // ══════════════════ MERGE GROUPS (066 — دمج مجموعتين v2) ══════════════════
  // ذريًا عبر RPC على السيرفر: حصص/واجبات/امتحانات المصدر تنتقل للمجموعة
  // الهدف، والطلاب المكررين (تليفون/اسم مطابق) يتوحدون في سجل واحد بنقل كل
  // سجلاتهم (حضور، درجات، واجبات، سلوك، مدفوعات) قبل حذف الصف المكرر.
  // scheduleMode: 'separate_times' → مواعيد المصدر تنضم لمواعيد الهدف
  // (المجموعة تبقى بمعادين) | 'same_time' → مواعيد المصدر تُحذف.
  const mergeGroups = async (sourceName, targetName, scheduleMode = 'separate_times') => {
    const isArabic = isArabicRef.current
    const tid = teacherIdRef.current
    if (!tid || !sourceName || !targetName || sourceName === targetName) return false
    setIsSaving(true)
    try {
      const { data, error } = await supabase.rpc('merge_groups', {
        p_teacher_id: tid,
        p_source: sourceName,
        p_target: targetName,
        p_stage: settingsRef.current?.group_meta?.[targetName]?.stage || null,
        p_schedule_mode: scheduleMode === 'same_time' ? 'same_time' : 'separate_times',
      })
      if (error) throw error
      const nextGroups = (settingsRef.current?.groups || []).filter((g) => g !== sourceName)
      const nextMeta = { ...(settingsRef.current?.group_meta || {}) }
      delete nextMeta[sourceName]
      const settingsResult = await updateSettingsRef.current({ groups: nextGroups, group_meta: nextMeta })
      if (settingsResult?.error) {
        // الدمج نفسه نجح — بس اسم المصدر لسه في القائمة؛ حذفه يدويًا آمن الآن
        showToast(isArabic
          ? `تم الدمج، لكن تعذر حذف «${sourceName}» من قائمة المجموعات — احذفها من الإعدادات يدويًا.`
          : 'Merged, but removing the old group from settings failed — delete it manually.', 'warning', 9000)
      }
      await loadAll()
      refreshTodayGroups()
      const r = data || {}
      const examsMoved = (r.standalone_exams ?? 0) + (r.online_exams ?? 0)
      const dupNote = (r.merged_duplicates ?? 0) > 0
        ? (isArabic ? ` · توحد ${r.merged_duplicates} طالب مكرر بنفس درجاته وحضوره` : ` · ${r.merged_duplicates} duplicate students unified with their grades`)
        : ''
      showToast(isArabic
        ? `تم دمج «${sourceName}» في «${targetName}»: ${r.students ?? 0} طالب · ${r.sessions ?? 0} حصة · ${r.homework ?? 0} واجب · ${examsMoved} امتحان${dupNote}.`
        : `Merged "${sourceName}" into "${targetName}": ${r.students ?? 0} students · ${r.sessions ?? 0} sessions · ${r.homework ?? 0} homework · ${examsMoved} exams${dupNote}.`, 'success', 8000)
      return true
    } catch (error) {
      console.error('Merge groups error:', error)
      showToast(isArabic ? `تعذر الدمج: ${error?.message || ''}` : `Merge failed: ${error?.message || ''}`, 'error')
      return false
    } finally { setIsSaving(false) }
  }

  // ══════════════════════════ CONTEXT VALUES ═══════════════════════════════
  // PERF: the giant value object used to be recreated on EVERY provider
  // render — any of ~20 state atoms re-rendered every useWorkspace()
  // consumer in the app. The value is now memoized on the data deps only
  // (all actions read refs, so they stay correct while frozen), and the
  // save-feedback state lives in a separate MetaCtx consumed only by the
  // small indicator components.
  // ── التقسيم النشط/المؤرشف (Task 42): ws.students = النشطون فقط (كل مسار
  // العمل اليومي بيشتغل عليه تلقائيًا)، ws.archivedStudents = المؤرشفون،
  // ws.allStudents = الكل (للبحث التاريخي). الحالة الداخلية/الـ refs تفضل
  // بالقائمة الكاملة عشان كل مواضع الحفظ الحالية تفضل شغالة زي ما هي.
  const activeStudents = useMemo(() => students.filter((s) => !s.archived), [students])
  const archivedStudents = useMemo(() => students.filter((s) => s.archived), [students])

  const metaValue = useMemo(() => ({
    savingIds, savedIds, isSaving, saveStatus, lastSavedAt,
    undoSnackbar, setUndoSnackbar, canRedo: canRedoState,
    queuePending, queueSyncing,
  }), [savingIds, savedIds, isSaving, saveStatus, lastSavedAt, undoSnackbar, canRedoState, queuePending, queueSyncing])

  const value = useMemo(() => ({
    // server state — students هنا النشطون فقط (المؤرشفون في archivedStudents)
    loading, students: activeStudents, archivedStudents, allStudents: students, examScoresByStudent, todayLogsByStudent, lessonSessions, allAttendance,
    restoreBusyIds,
    absenceStreaks, todayGroups, groupSchedule, broadcasts, examsList, activeLessonId, activeLesson,
    lessonAttendanceByStudent, groups, groupMeta, ranks, settings, effectiveTeacherId, multiGroupEnabled,
    parentPhoneEnabled, callQueueEnabled,
    standaloneExams, standaloneExamScores, standaloneExamAudit, homeworkTasks, homeworkSubmissions, onlineExams, onlineExamAttempts,
    // actions (stable — read refs internally)
    loadAll, refreshTodayGroups, refreshSettings, refreshExamData, setActiveLessonId,
    setAttendance, updateHW, adjustPoints, logAction, patchStudent,
    openLessonForGroup, saveSessionContent, finishLesson, markAllPresent, markGroupAbsences,
    saveStudent, bulkAddStudents, validateBulkRows, deleteStudent, addWarning, removeWarning,
    bulkAssignGroup, bulkDeleteStudents, restoreStudents, enqueueCalls,
    saveExam, addGroup, updateGroup, renameGroup, deleteGroup, mergeGroups, updateLessonExtraDates,
    createStandaloneExam, saveStandaloneScore, updateStandaloneExam, deleteStandaloneExam, refreshStandaloneExams, ungradeStandaloneStudent,
    refreshHomework, createHomeworkTask, updateHomeworkTask, setHomeworkTaskStatus, deleteHomeworkTask,
    refreshOnlineExams, createOnlineExam, setOnlineExamStatus, deleteOnlineExam, resetOnlineExamAttempt,
    handleUndo, handleRedo, handleHistoryRestore, syncPendingSaves,
    // derived helpers
    sessionStudentsFor, countsForLesson, showToast,
    checkAcademicWarning: (sid) => checkAcademicWarning(examScoresByStudent[sid] || []),
    isArabic, t,
    isOnline,
  }), [loading, students, activeStudents, archivedStudents, restoreBusyIds, examScoresByStudent, todayLogsByStudent, lessonSessions, allAttendance,
    absenceStreaks, todayGroups, groupSchedule, broadcasts, examsList, activeLessonId, activeLesson,
    lessonAttendanceByStudent, groups, groupMeta, ranks, settings, effectiveTeacherId, multiGroupEnabled,
    parentPhoneEnabled, callQueueEnabled,
    standaloneExams, standaloneExamScores, standaloneExamAudit, homeworkTasks, homeworkSubmissions, onlineExams, onlineExamAttempts,
    loadAll, refreshTodayGroups, refreshSettings, refreshExamData,
    openLessonForGroup, finishLesson, markGroupAbsences, validateBulkRows,
    sessionStudentsFor, countsForLesson, showToast, isArabic, t, isOnline])

  // Dev/diagnostics handle: lets support tooling and E2E tests inspect live
  // server state without prop drilling. Not used by business logic.
  if (typeof window !== 'undefined') window.__NOKHBA_WS = { ...value, ...metaValue }

  return (
    <MetaCtx.Provider value={metaValue}>
      <Ctx.Provider value={value}>{children}</Ctx.Provider>
    </MetaCtx.Provider>
  )
}
