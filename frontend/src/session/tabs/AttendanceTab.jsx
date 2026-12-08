import { Suspense, useMemo, useState, useEffect } from 'react'
import { lazySafe } from '../../lib/lazyChunk'
import { useWorkspace, useWorkspaceMeta, normalizeArabicSearch } from '../../store/WorkspaceStore'
import { useUI } from '../../shell/UIContext'
import { studentInGroup, gradeLabel } from '../../lib/helpers'
import Modal from '../../components/Modal'

// PERF (performance round): html5-qrcode (~230 KB minified) streams in the
// first time the teacher actually opens the scanner — never up front.
const QRSessionScanner = lazySafe(() => import('../QRSessionScanner'))
const ScannerFallback = () => <div className="nk-row" style={{ opacity: 0.6 }}>…</div>

const STATUS_LABEL = { 'حاضر': 'حاضر', 'غائب': 'غائب', 'لم يرصد': 'لم يُرصد' }

// ═══════════════════════════════════════════════════════════════════════════
// ATTENDANCE TAB — COMPACT LIST (mobile UX restructure, spec 6–13, 30–32)
//
// The sequential student-by-student wizard is REMOVED. Attendance is ONE
// compact list the teacher scans and marks directly:
//
//   [Exit Focus]  Attendance  [status]
//   [search ……………………]  [QR]
//   student row  [حاضر] [غائب]
//   student row  [حاضر] [غائب]
//   …
//   ── Complete Attendance ──   ← explicit stage completion (spec 13)
//
// - Search is INTEGRATED: type → the list filters in place → keep the
//   keyboard open → mark directly from the results → clear → next. With
//   `interactive-widget=resizes-content` the whole flow stays above the
//   keyboard (spec 9–10). No separate search screen, no scrolling hunt.
// - Marks persist INSTANTLY through the production RPC (upsert_lesson_attendance)
//   — every tap is already autosave (spec 25–26). Offline marks queue.
// - "Complete Attendance" is an explicit teacher action — task progress is
//   NOT derived from the percentage of marked students (spec 13).
// - Session-level absent answer (spec 30–32): who was absent THIS session +
//   absence reports, shown only when absentees exist (context before capability).
// ═══════════════════════════════════════════════════════════════════════════
export default function AttendanceTab({ groupId, lessonOpen, editingPast, onCompleteStage, absentIntent }) {
  const ws = useWorkspace()
  const ui = useUI()
  const wsMeta = useWorkspaceMeta()
  const { isArabic } = ws
  const [search, setSearch] = useState('')
  const [filter, setFilter] = useState('all') // all | present | absent | unrecorded
  const [qrOpen, setQrOpen] = useState(false)
  const [addOpen, setAddOpen] = useState(false)
  // Task 42 — الطلاب المؤرشفون في المجموعة دي (غايبين عن آخر حصتين تلقائيًا):
  // شريط مطوي أسفل القائمة — الطالب اللي رجع يسترجع من هنا ويظهر في الشبكة فورًا.
  const [showArchived, setShowArchived] = useState(false)
  // NON-BLOCKING RESTORE UI (owner spec «الطالب المؤرشف», 2026-12): حالة
  // تحميل لزرار «استرجاع الكل» + أخطاء تظهر داخل الشريط نفسه — الشريط لا
  // يوقف أي حاجة تانية في الشاشة، والنجاح بيخلي الطالب ينتقل للقائمة
  // الأساسية فورًا (reactive من الستور — بدون أي reload).
  const [restoreAllBusy, setRestoreAllBusy] = useState(false)
  const [restoreAllMsg, setRestoreAllMsg] = useState(null) // { kind: 'error' | 'done', text }
  const restoreBusy = ws.restoreBusyIds || new Set()
  // EDIT PAST SESSION: lessonOpen (today's flow) OR the explicit edit toggle
  // from the workspace header both unlock the same controls.
  const editable = lessonOpen || Boolean(editingPast)
  // Completed-lesson writes need the store's explicit bypass.
  const editOpts = lessonOpen ? undefined : { allowCompleted: true }

  const students = ws.sessionStudentsFor(groupId)
  const archivedForGroup = useMemo(() => (ws.archivedStudents || []).filter((s) => studentInGroup(s, groupId)), [ws.archivedStudents, groupId])
  const attendanceMap = ws.lessonAttendanceByStudent
  const counts = ws.countsForLesson(groupId)

  const statusOf = (s) => attendanceMap[s.id]?.status || 'لم يرصد'

  const visible = useMemo(() => {
    const q = normalizeArabicSearch(search)
    return students.filter((s) => {
      const status = statusOf(s)
      if (filter === 'present' && status !== 'حاضر') return false
      if (filter === 'absent' && status !== 'غائب') return false
      if (filter === 'unrecorded' && status !== 'لم يرصد') return false
      if (!q) return true
      return normalizeArabicSearch([s.name, s.code, s.phone].filter(Boolean).join(' ')).includes(q)
    })
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [students, search, filter, attendanceMap])

  // "View absent" jump from the Report tab ribbon (teacher request): when the
  // counter changes, pre-filter the list to the absent students and scroll up.
  useEffect(() => {
    if (!absentIntent) return
    setFilter('absent')
    setSearch('')
    window.scrollTo({ top: 0, behavior: 'smooth' })
  }, [absentIntent])

  // OPTIMISTIC ATTENDANCE (owner spec 2026-12): الحفظ أصلاً فوري (الستور
  // يطبّق الحالة قبل الطلب)، ولم نعد نعطّل أي زرار أثناء الحفظ — الضغط
  // المتسلسل على كذا طالب (وعلى نفس الطالب) كل يتسجل بالترتيب عبر الـ
  // coalescing في الستور. مؤشر الحفظ الغير حاجز بس هو الذي ظاهر (« …»).

  // «استرجاع الكل» — عملية واحدة للقسم كله بدل N ضغطة. غير حاجزة: الطلب
  // بياخد timeout داخلي من الستور، والفشل بيرجع الزرار شغال والرسالة تظهر هنا.
  const restoreAll = async () => {
    if (restoreAllBusy || !archivedForGroup.length) return
    const n = archivedForGroup.length
    // QA 2026-12 (P5): a bulk action that touches every archived student in
    // the group asks first, and says how many it will affect.
    const ok = await ui.askConfirm(
      isArabic
        ? `هيتم استرجاع ${n} ${n === 1 ? 'طالب' : 'طلاب'} مؤرشف للقائمة الأساسية — متأكد؟`
        : `Restore ${n} archived student${n === 1 ? '' : 's'} to the active list?`,
      { title: isArabic ? 'استرجاع المؤرشفين' : 'Restore archived students', confirmLabel: isArabic ? 'استرجاع' : 'Restore' },
    )
    if (!ok) return
    setRestoreAllBusy(true)
    setRestoreAllMsg(null)
    try {
      const res = await ws.restoreStudents(archivedForGroup.map((s) => s.id))
      if (res?.error) {
        setRestoreAllMsg({ kind: 'error', text: isArabic ? 'تعذر استرجاع بعض الطلاب — جرّب تاني. اللي نجح اتسترجع فعلًا.' : 'Some students failed to restore — try again.' })
      } else if ((res?.ok || 0) > 0) {
        setRestoreAllMsg({ kind: 'done', text: isArabic ? `تم استرجاع ${res.ok} ${res.ok === 1 ? 'طالب' : 'طلاب'} — بقوا قابلين للإرسال في القائمة الأساسية.` : `${res.ok} restored — they are sendable again.` })
      } else {
        setRestoreAllMsg({ kind: 'done', text: isArabic ? 'الكل اتسترجع بالفعل (ممكن من جهاز تاني) — القائمة بتتحدث.' : 'Already restored (maybe from another device) — list refreshed.' })
      }
    } catch {
      setRestoreAllMsg({ kind: 'error', text: isArabic ? 'تعذر الاسترجاع — حاول تاني.' : 'Restore failed — try again.' })
    } finally {
      setRestoreAllBusy(false)
    }
  }

  // BULK MARKS ASK FIRST (QA 2026-12, P5): «الكل حاضر» / «الباقي غائبًا» change
  // every student in the group in one tap, so each one confirms the count first.
  const askMarkAllPresent = async () => {
    if (!counts.total) return
    const ok = await ui.askConfirm(
      isArabic ? `هيتسجل «حاضر» لكل ${counts.total} طالب في المجموعة — متأكد؟` : `Mark all ${counts.total} students present?`,
      { title: isArabic ? 'الكل حاضر' : 'All present', confirmLabel: isArabic ? 'تأكيد' : 'Confirm' },
    )
    if (ok) ws.markAllPresent(groupId, ws.activeLessonId, editOpts)
  }
  const askMarkAbsences = async () => {
    const n = counts.unrecorded
    if (!n) return
    const ok = await ui.askConfirm(
      isArabic ? `هيتسجل «غائب» لـ ${n} طالب لسه مش مرصدين — متأكد؟` : `Mark ${n} unmarked student${n === 1 ? '' : 's'} absent?`,
      { title: isArabic ? 'الباقي غائبًا' : 'Rest absent', confirmLabel: isArabic ? 'تأكيد' : 'Confirm' },
    )
    if (ok) ws.markGroupAbsences(groupId, ws.activeLessonId, editOpts)
  }

  // Task 42 — شريط المؤرشفين مشترك بين العرضين (للقراءة والتحرير) — الطالب
  // الراجع يسترجع من هنا في الحالتين.
  const archivedStrip = archivedForGroup.length > 0 ? (
    <div className="mt-2 rounded-xl border border-dashed" style={{ borderColor: 'var(--surface-border)' }}>
      <div className="w-full flex items-center justify-between gap-2 px-3 py-2 text-[.72rem] font-bold text-fg-muted">
        <button
          className="flex items-center gap-1.5 bg-transparent border-0 p-0 text-[.72rem] font-bold text-fg-muted cursor-pointer"
          onClick={() => setShowArchived((v) => !v)}
          aria-expanded={showArchived}
        >
          <span>{isArabic ? `المؤرشفون (${archivedForGroup.length}) — غايبين عن آخر حصتين` : `Archived (${archivedForGroup.length}) — missed the last 2 lectures`}</span>
          <span>{showArchived ? '▴' : '▾'}</span>
        </button>
        {/* استرجاع الكل — العملية الواحدة بدل N ضغطة؛ حالة تحميل واضحة
            ومفيش تعليق: الطلب بياخد timeout والفشل بيرجّع الزرار شغال. */}
        <button
          className="!min-h-0 shrink-0 rounded-lg px-2.5 py-1 text-[.66rem] font-extrabold disabled:opacity-60"
          style={{ background: '#e7f8ee', color: '#0c6b50', border: '1px solid #b5e5d2' }}
          disabled={restoreAllBusy}
          onClick={restoreAll}
          title={isArabic ? 'إرجاع كل المؤرشفين في المجموعة دي للقائمة الأساسية' : 'Restore every archived student in this group'}
        >{restoreAllBusy ? (isArabic ? '… جاري الاسترجاع' : 'Restoring…') : (isArabic ? '↩ استرجاع الكل' : '↩ Restore all')}</button>
      </div>
      {restoreAllMsg && (
        <p className="px-3 pb-2 m-0 text-[.68rem] font-bold" style={{ color: restoreAllMsg.kind === 'error' ? 'var(--danger, #dc2626)' : 'var(--ok-strong, #0c6b50)' }} role={restoreAllMsg.kind === 'error' ? 'alert' : 'status'}>
          {restoreAllMsg.kind === 'error' ? '⚠ ' : '✓ '}{restoreAllMsg.text}
        </p>
      )}
      {showArchived && (
        <div className="grid gap-1.5 px-3 pb-3">
          {archivedForGroup.map((s) => {
            const busy = restoreBusy.has(s.id)
            return (
              <div key={s.id} className="flex items-center justify-between gap-2 rounded-lg px-2.5 py-1.5" style={{ background: 'var(--surface-container-high)' }}>
                <span className="min-w-0">
                  <b className="block truncate text-[.8rem]" style={{ color: 'var(--fg)' }}>{s.name}{busy && ' …'}</b>
                  {s.archived_at && <small className="text-fg-subtle text-[.62rem]">{new Date(s.archived_at).toLocaleDateString(isArabic ? 'ar-EG-u-nu-latn' : 'en-GB')}</small>}
                </span>
                {/* زرار الاسترجاع الفردي: حالة تحميل على الزرار نفسه، timeout
                    ومعالجة خطأ في الستور، والفشل بيرجّعه شغال والطالب مكانه. */}
                <button
                  className="!min-h-[2.5rem] shrink-0 rounded-lg px-3 py-2 text-[.7rem] font-extrabold disabled:opacity-60"
                  style={{ background: '#e7f8ee', color: '#0c6b50', border: '1px solid #b5e5d2' }}
                  disabled={busy}
                  onClick={() => ws.restoreStudents?.([s.id])}
                  aria-label={`${isArabic ? 'استرجاع' : 'Restore'} ${s.name}`}
                  title={isArabic ? `إرجاع ${s.name} لقائمة الحضور` : `Bring ${s.name} back to the attendance list`}
                >{busy ? (isArabic ? '… جاري' : '…') : `↩ ${isArabic ? 'استرجاع' : 'Restore'}`}</button>
              </div>
            )
          })}
        </div>
      )}
    </div>
  ) : null

  // ── Read-only view (completed session, edit mode OFF) ──
  if (!editable) {
    return (
      <div>
        <div className="nk-notice mb-4">
          {isArabic
            ? 'هذه الحصة منتهية ومحفوظة — الحضور للعرض فقط. اضغط «✎ تعديل بيانات هذه الحصة» فوق عشان تصحّح الحضور أو الواجب أو الدرجات.'
            : 'This session is completed and locked — attendance is read-only. Press “Edit this session” above to fix attendance, homework, or grades.'}
        </div>
        <input
          className="glass-input rounded-xl px-3.5 py-2.5 text-sm w-full mb-3"
          placeholder={isArabic ? 'بحث بالاسم أو الكود...' : 'Search name / code...'}
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          aria-label={isArabic ? 'بحث سريع' : 'Quick search'}
        />
        <div className="grid gap-2">
          {visible.map((s) => {
            const status = attendanceMap[s.id]?.status || 'لم يرصد'
            return (
              <div key={s.id} className="nk-att-row">
                <span className="nk-att-row__name">
                  <b className="truncate">{s.name}</b>
                  <small>{STATUS_LABEL[status] || status}</small>
                </span>
                <span className={`nk-pill ${status === 'حاضر' ? 'nk-pill-live' : status === 'غائب' ? 'nk-pill-danger' : 'nk-pill-neutral'}`}>
                  {STATUS_LABEL[status] || status}
                </span>
              </div>
            )
          })}
          {visible.length === 0 && <p className="text-sm text-fg-muted text-center py-6">{isArabic ? (search ? 'لا نتائج مطابقة' : 'لا يوجد طلاب في هذه المجموعة') : (search ? 'No matching students' : 'No students in this group')}</p>}
        </div>
        {archivedStrip}
      </div>
    )
  }


  return (
    <div>
      {/* TOP ACTION — inline-END (top-left AR / top-right EN), teacher request.
          Past-session editing shows an amber banner instead of the stage
          completion action (that belongs to today's pipeline). */}
      {lessonOpen ? (
        <div className="flex justify-end mb-2">
          <button
            className="btn-gold rounded-xl px-4 py-2.5 text-[.78rem] font-extrabold !min-h-[2.75rem]"
            onClick={() => onCompleteStage?.()}
          >
            ✓ {isArabic ? 'إتمام الحضور والمتابعة ←' : 'Complete attendance →'}
          </button>
        </div>
      ) : (
        <div className="nk-notice mb-3" style={{ borderColor: 'var(--warn, #f59e0b)' }}>
          {isArabic
            ? '✎ أنت بتعدّل حصة قديمة — كل ضغطة بتتحفظ فورًا والنقاط بتُعاد تلقائيًا، وسجل الحضور الأصلي بيتحدث في مكانه.'
            : '✎ Editing a past session — every tap saves instantly, points are re-computed, and the original record updates in place.'}
        </div>
      )}

      {/* Sticky tools — search stays reachable while the list scrolls; with
          resizes-content the results remain visible ABOVE the keyboard. */}
      <div className="nk-att-tools">
        <input
          className="glass-input rounded-xl px-3.5 py-2.5 text-sm flex-1 min-w-0"
          placeholder={isArabic ? 'اكتب اسم الطالب...' : 'Type a student name...'}
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          enterKeyHint="search"
          autoComplete="off"
          aria-label={isArabic ? 'بحث سريع عن طالب' : 'Quick student search'}
        />
        <button className="nk-wf-ghost shrink-0" onClick={() => setQrOpen(true)} title={isArabic ? 'مسح QR الطالب' : 'Scan student QR'}>
          QR
        </button>
        {/* Quick multi-add (teacher request): students added here land in the
            session's group instantly and show up in this attendance list. */}
        <button
          className="nk-wf-ghost shrink-0"
          onClick={() => setAddOpen(true)}
          title={isArabic ? 'إضافة أكتر من طالب للمجموعة' : 'Add multiple students'}
        >
          ＋
        </button>
      </div>

      {/* Filter chips + live counts — compact, horizontally scrollable */}
      <div className="nk-att-chips" role="group" aria-label={isArabic ? 'فلترة القائمة' : 'Filter list'}>
        {[
          ['all', isArabic ? `الكل (${counts.total})` : `All (${counts.total})`],
          ['unrecorded', isArabic ? `لم يُرصد (${counts.unrecorded})` : `Unmarked (${counts.unrecorded})`],
          ['present', isArabic ? `حاضر (${counts.present})` : `Present (${counts.present})`],
          ['absent', isArabic ? `غائب (${counts.absent})` : `Absent (${counts.absent})`],
        ].map(([key, label]) => (
          <button
            key={key}
            onClick={() => setFilter(key)}
            aria-pressed={filter === key}
            className={filter === key ? 'nk-att-chip nk-att-chip--on' : 'nk-att-chip'}
          >
            {label}
          </button>
        ))}
        {/* Bulk shortcuts (kept from the removed bottom bar, now tiny and
            non-blocking): mark everyone present / mark the unrecorded absent.
            The absence RPC previously failed ('تعذر رصد الغائبين') — the store
            now uses the same per-student path as manual marking. */}
        <button
          className="nk-att-chip shrink-0"
          onClick={askMarkAllPresent}
          title={isArabic ? 'رصد كل الطلاب حاضر دفعة واحدة' : 'Mark everyone present in one tap'}
        >
          ✓ {isArabic ? 'الكل حاضر' : 'All present'}
        </button>
        <button
          className="nk-att-chip shrink-0"
          onClick={askMarkAbsences}
          title={isArabic ? 'رصد غير المرصد غائبًا' : 'Mark unmarked students absent'}
        >
          ✗ {isArabic ? 'الباقي غائبًا' : 'Rest absent'}
        </button>
      </div>

      {/* The list — compact rows, direct Present/Absent taps, one tap per mark */}
      <div className="grid gap-1.5 nk-att-list">
        {visible.map((s) => {
          const status = statusOf(s)
          const savingRow = wsMeta.savingIds.has(s.id)
          const savedRow = wsMeta.savedIds.has(s.id)
          return (
            <div key={s.id} className={`nk-att-row${status === 'حاضر' ? ' nk-att-row--present' : status === 'غائب' ? ' nk-att-row--absent' : ''}`}>
              <span className="nk-att-row__name">
                <b className="truncate">
                  {s.name}{savingRow ? ' …' : ''}
                  {status === 'غائب' && (s.warnings || 0) > 0 && (
                    <span className="nk-pill nk-pill-danger !text-[.58rem] ms-1.5 align-middle" title={isArabic ? 'الإنذارات المسجلة' : 'Recorded warnings'}>{s.warnings}</span>
                  )}
                </b>
                <small>
                  {savedRow ? `✓ ${isArabic ? 'تم الحفظ' : 'Saved'}` : [s.code, gradeLabel(s.stage, isArabic)].filter(Boolean).join(' · ') || (STATUS_LABEL[status] || status)}
                </small>
              </span>
              <span className="nk-seg nk-seg--att" role="group" aria-label={`${s.name} attendance`}>
                <button
                  className={status === 'حاضر' ? 'nk-on-present' : ''}
                  aria-pressed={status === 'حاضر'}
                  onClick={() => ws.setAttendance(s.id, 'حاضر', ws.activeLessonId, editOpts)}
                >
                  {isArabic ? 'حاضر' : 'Present'}
                </button>
                <button
                  className={status === 'غائب' ? 'nk-on-absent' : ''}
                  aria-pressed={status === 'غائب'}
                  onClick={() => ws.setAttendance(s.id, 'غائب', ws.activeLessonId, editOpts)}
                >
                  {isArabic ? 'غائب' : 'Absent'}
                </button>
                <button
                  className={status === 'لم يرصد' ? 'nk-on-neutral' : ''}
                  aria-pressed={status === 'لم يرصد'}
                  title={isArabic ? 'مسح الرصد' : 'Clear mark'}
                  disabled={status === 'لم يرصد'}
                  onClick={() => ws.setAttendance(s.id, 'لم يرصد', ws.activeLessonId, editOpts)}
                >
                  ⟲
                </button>
              </span>
            </div>
          )
        })}
        {visible.length === 0 && (
          <p className="text-center py-6 text-sm text-fg-muted">
            {students.length === 0
              ? (isArabic ? `مفيش طلاب في مجموعة «${groupId}» لسه — ضيفهم من زرار ＋ فوق` : `No students in “${groupId}” yet — add them with the ＋ button above`)
              : (isArabic ? 'لا نتائج مطابقة' : 'No matching students')}
          </p>
        )}
      </div>

      {archivedStrip}

      {/* The primary "Complete Attendance" action lives at the TOP of this
          tab (inline-END); the sticky bottom bar no longer exists. */}

      <Suspense fallback={qrOpen ? <ScannerFallback /> : null}>
        <QRSessionScanner
          open={qrOpen}
          onClose={() => setQrOpen(false)}
          students={ws.students}
          activeLessonId={ws.activeLessonId}
          markPresent={async (studentId) => {
            try {
              await ws.setAttendance(studentId, 'حاضر', ws.activeLessonId, editOpts)
              return true
            } catch { return false }
          }}
        />
      </Suspense>

      {addOpen && <QuickAddStudentsModal groupId={groupId} onClose={() => setAddOpen(false)} />}

    </div>
  )
}

// ═══════════════════════════════════════════════════════════════════════════
// QUICK MULTI-ADD (attendance tab, teacher request): a small ＋ button in the
// attendance tools opens this compact modal — add several students at once
// WITHOUT leaving the session. The group is FIXED to the current session's
// group (that is the whole point: they must appear in THIS list immediately);
// the stage inherits the group's stage (group is authoritative, same rule as
// StudentModal). Validation + storage are the SAME pure helpers StudentsArea
// uses (validateBulkRows / bulkAddStudents) — one source of truth, no second
// student-creation path. QR link generation is intentionally NOT repeated
// here — it stays a StudentsArea concern, this flow stays light.
// ═══════════════════════════════════════════════════════════════════════════
function QuickAddStudentsModal({ groupId, onClose }) {
  const ws = useWorkspace()
  const { isArabic } = ws
  const [rows, setRows] = useState([{ name: '', phone: '' }, { name: '', phone: '' }, { name: '', phone: '' }])
  const [saving, setSaving] = useState(false)
  const [problems, setProblems] = useState([])

  const setRow = (i, patch) => setRows((prev) => prev.map((r, j) => (j === i ? { ...r, ...patch } : r)))
  // Group + stage are bound at save time from the session's group — nothing
  // per-row to configure, so the modal stays tiny.
  const filled = rows
    .map((r) => ({ ...r, group: groupId, stage: ws.groupMeta?.[groupId]?.stage || '' }))
    .filter((r) => String(r.name || '').trim() || String(r.phone || '').trim())

  // 44k: only real errors block the save — duplicate guardian-phone rows
  // (severity 'warning') proceed and are flagged in amber instead.
  const errorProblems = problems.filter((p) => p.severity !== 'warning')
  const warningProblems = problems.filter((p) => p.severity === 'warning')

  const save = async () => {
    if (saving) return
    if (!filled.length) {
      setProblems([{ index: -1, reason: isArabic ? 'أدخل طالبًا واحدًا على الأقل' : 'Enter at least one student' }])
      return
    }
    setSaving(true)
    try {
      // Pure validation first — nothing is written until it passes; only
      // error-severity problems block. ONE batched insert via the store.
      const found = ws.validateBulkRows(filled)
      const errors = found.filter((p) => p.severity !== 'warning')
      if (errors.length) { setProblems(found); return }
      setProblems(found) // keep any guardian-phone warnings visible while saving
      const res = await ws.bulkAddStudents(filled, () => {})
      if (res.ok) onClose()
      else setProblems(res.problems || [])
    } finally {
      setSaving(false)
    }
  }

  return (
    <Modal open onClose={onClose} title={isArabic ? `إضافة طلاب — ${groupId}` : `Add students — ${groupId}`}>
      <p className="text-[.72rem] text-fg-muted mt-0 mb-3">
        {isArabic
          ? `هيتم إضافتهم في مجموعة «${groupId}» ويظهروا في قائمة الحضور فورًا بعد الحفظ.`
          : `They will be added to “${groupId}” and appear in the attendance list right after saving.`}
      </p>
      <div className="grid gap-2">
        {rows.map((r, i) => (
          <div key={i} className="flex flex-wrap gap-1.5 items-center">
            <input
              className="glass-input rounded-xl px-3 py-2 text-sm flex-1 min-w-[9rem] sm:flex-[2]"
              placeholder={isArabic ? 'اسم الطالب' : 'Student name'}
              value={r.name}
              onChange={(e) => setRow(i, { name: e.target.value })}
              autoComplete="off"
            />
            <input
              className="glass-input rounded-xl px-3 py-2 text-[.8rem] flex-1 min-w-[9.5rem] sm:flex-none sm:w-[9.5rem]"
              placeholder={isArabic ? 'الهاتف (اختياري)' : 'Phone (optional)'}
              value={r.phone}
              inputMode="tel"
              onChange={(e) => setRow(i, { phone: e.target.value })}
              autoComplete="off"
            />
            <button
              type="button"
              className="btn-ghost !min-h-0 rounded-lg px-2 py-1.5 text-[.7rem] shrink-0"
              disabled={rows.length === 1 || saving}
              onClick={() => setRows((prev) => prev.filter((_, j) => j !== i))}
              title={isArabic ? 'إزالة الصف' : 'Remove row'}
            >✕</button>
          </div>
        ))}
      </div>
      <button
        type="button"
        className="btn-ghost rounded-xl px-3 py-2 text-[.72rem] font-extrabold mt-2"
        onClick={() => setRows((prev) => [...prev, { name: '', phone: '' }])}
      >
        ＋ {isArabic ? 'إضافة صف' : 'Add row'}
      </button>
      {errorProblems.length > 0 && (
        <div className="nk-notice mt-3" style={{ borderColor: 'var(--danger, #ef4444)' }} role="alert">
          <ul className="m-0 pe-4 text-[.7rem] leading-6">
            {errorProblems.map((p, i) => <li key={i}>{p.index >= 0 ? `${isArabic ? 'طالب' : 'Student'} ${p.index + 1}: ` : ''}{p.reason}</li>)}
          </ul>
        </div>
      )}
      {warningProblems.length > 0 && (
        <div className="nk-notice mt-3" style={{ borderColor: 'var(--warn-border, rgba(245,158,11,.35))', background: 'var(--warn-bg, rgba(245,158,11,.12))', color: 'var(--warn-strong, #b45309)' }}>
          <b className="text-[.7rem] block mb-1">{isArabic ? `تنبيهات — يُسمح بالحفظ (${warningProblems.length}):` : `Warnings — saving is allowed (${warningProblems.length}):`}</b>
          <ul className="m-0 pe-4 text-[.7rem] leading-6">
            {warningProblems.map((p, i) => <li key={i}>{p.index >= 0 ? `${isArabic ? 'طالب' : 'Student'} ${p.index + 1}: ` : ''}{p.reason}</li>)}
          </ul>
          <span className="text-[.64rem] block mt-1">{isArabic ? 'تكرار رقم ولي الأمر طبيعي بين الأخوة — هيتسجلوا عادي وبيصلك تنبيه بعد الحفظ.' : 'Sharing a guardian phone is normal for siblings — saved normally, with a note after saving.'}</span>
        </div>
      )}
      <div className="flex justify-end gap-2 mt-4">
        <button type="button" className="btn-ghost rounded-xl px-4 py-2.5 text-[.74rem] font-extrabold" onClick={onClose}>
          {isArabic ? 'إلغاء' : 'Cancel'}
        </button>
        <button
          type="button"
          className="btn-navy rounded-xl px-4 py-2.5 text-[.74rem] font-extrabold disabled:opacity-50"
          disabled={saving}
          onClick={save}
        >
          {saving ? (isArabic ? 'جاري الحفظ…' : 'Saving…') : (isArabic ? 'حفظ الطلاب' : 'Save students')}
        </button>
      </div>
    </Modal>
  )
}
