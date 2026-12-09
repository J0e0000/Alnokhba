import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import Icon from '../components/icons'
import { useWorkspace } from '../store/WorkspaceStore'
import { useUI } from '../shell/UIContext'
import { useAuth } from '../context/AuthContext'
import { supabase } from '../lib/supabaseClient'
import { contactKindLabel, formatWhatsAppPhone, buildWhatsAppUrl, studentInGroup, resolveContactPhone } from '../lib/helpers'
import { normalizeArabicSearch } from '../store/WorkspaceStore'
import { CK, saveCheckpoint, loadCheckpoint, clearCheckpoint } from '../lib/checkpoints'
import { allowedCallActions, groupQueueRows } from '../lib/callQueue'

// ═══════════════════════════════════════════════════════════════════════════
// CALLING QUEUE (migration 068) — قائمة اتصال مخصصة، مستقلة تمامًا عن قائمة
// رسائل واتساب (جداول وحالات منفصلة، ومفيش أي state مشترك).
//
//  • الحالة على السيرفر (call_queue): الـ refresh وتغيير الصفحة وتبديل
//    التطبيق وتسجيل الخروج عمرهم ما بيضيّعوا القائمة.
//  • claim_next_call RPC (FOR UPDATE SKIP LOCKED): مستخدمين اتنين في نفس
//    اللحظة مستحيل يحجزوا نفس المكالمة.
//  • «تم الاتصال» بزر صريح بس — فتح تطبيق الهاتف (tel: link) عمره ما
//    بيكمّل المكالمة تلقائيًا.
//  • نقطة حفظ (operation_checkpoints / call_queue): لو اتقطعت في نص مكالمة،
//    لما ترجع تلاقي «اتصال جارٍ» وبتكمل من نفس المكان — والحالة تتطابق مع
//    قاعدة البيانات الفعلية قبل الاستئناف (reconcile).
//
//  • PENDING ACTIONS (owner live-review item 2): شاشة الاتصالات كانت بترجع
//    قايمه فاضية بالرغم من أن الرئيسية بتعداد «إجراءات معلقة» — القايمتين
//    بيتغذوا من مصدرين مختلفين. القسم المشتق تحت بيحسب نفس إجراءات الرئيسية
//    بالظبط (طلاب حضورهم مش مترصد في حصة مفتوحة + طلاب مجموعات يومها لسه
//    مبدأتش) وبيعرضهم هنا كصفوف قابلة للتنفيذ: الطالب، رقمه (اتصال/واتساب)،
//    وسبب المكالمة.
// ═══════════════════════════════════════════════════════════════════════════

const REFRESH_MS = 20000

const STATUS_META = {
  pending:      { label: 'قيد الانتظار',  color: '#d97706', bg: 'rgba(217,119,6,.12)' },
  in_progress:  { label: 'جاري الاتصال',  color: '#2563eb', bg: 'rgba(37,99,235,.12)' },
  completed:    { label: 'تم الاتصال',    color: '#059669', bg: 'rgba(5,150,105,.12)' },
  failed:       { label: 'لم يرد',        color: '#dc2626', bg: 'rgba(220,38,38,.12)' },
  cancelled:    { label: 'ملغي',          color: '#64748b', bg: 'rgba(100,116,139,.12)' },
}

function StatusChip({ status }) {
  const m = STATUS_META[status] || STATUS_META.pending
  return (
    <span className="nk-pill shrink-0" style={{ color: m.color, background: m.bg }}>
      {m.label}
    </span>
  )
}

export default function CallQueueArea() {
  const ws = useWorkspace()
  const ui = useUI()
  const { profile } = useAuth()
  const isArabic = ws.isArabic
  const myUid = profile?.id || null
  const teacherId = ws.effectiveTeacherId

  const [rows, setRows] = useState([])
  const [loading, setLoading] = useState(true)
  const [active, setActive] = useState(null)          // the row I claimed (in_progress)
  const [resultNote, setResultNote] = useState('')
  const [busy, setBusy] = useState('')
  const [showPicker, setShowPicker] = useState(false)
  const [pickerSearch, setPickerSearch] = useState('')
  const [pickerPicked, setPickerPicked] = useState(() => new Set())
  const [callPref, setCallPref] = useState('auto') // student | parent | auto
  const [filter, setFilter] = useState('live')        // live | done
  const [resumedNotice, setResumedNotice] = useState('')
  const rowsRef = useRef([]); rowsRef.current = rows

  // ── data ──────────────────────────────────────────────────────────────────
  const refresh = useCallback(async () => {
    if (!teacherId || !ws.callQueueEnabled) { setLoading(false); return }
    try {
      const { data, error } = await supabase.from('call_queue')
        .select('*')
        .eq('teacher_id', teacherId)
        .order('created_at', { ascending: true })
        .limit(300)
      if (error) throw error
      setRows(data || [])
    } catch (e) {
      console.warn('call_queue load failed:', e?.message)
    } finally {
      setLoading(false)
    }
  }, [teacherId, ws.callQueueEnabled])

  useEffect(() => { refresh() }, [refresh])

  // Light polling + refresh when the tab becomes visible again (returning
  // from another app/tab reconciles the view with the DB immediately).
  // PAGE VISIBILITY (owner spec 2026-12): while the tab is HIDDEN the polling
  // pauses completely — no background requests every 20s; one calm refresh
  // fires on return.
  useEffect(() => {
    if (!ws.callQueueEnabled) return
    const t = setInterval(() => {
      if (document.visibilityState === 'visible') refresh()
    }, REFRESH_MS)
    const onVis = () => { if (document.visibilityState === 'visible') refresh() }
    document.addEventListener('visibilitychange', onVis)
    return () => { clearInterval(t); document.removeEventListener('visibilitychange', onVis) }
  }, [refresh, ws.callQueueEnabled])

  // ── CHECKPOINT RESUME (session recovery) ─────────────────────────────────
  // Load my saved checkpoint, reconcile it with the ACTUAL DB rows: the
  // in-progress call resumes only if the row is still in_progress AND still
  // claimed by me — otherwise the checkpoint is stale and gets cleared.
  useEffect(() => {
    if (!teacherId || !ws.callQueueEnabled) return
    let alive = true
    ;(async () => {
      const ck = await loadCheckpoint(teacherId, CK.CALL_QUEUE)
      if (!alive || !ck?.payload?.activeId) return
      const row = (rowsRef.current || []).find((r) => r.id === ck.payload.activeId)
      if (row && row.status === 'in_progress' && (!myUid || row.claimed_by === myUid)) {
        setActive(row)
        setResultNote(row.last_result_note || '')
        setResumedNotice(isArabic ? 'استأنفنا اتصالك الجاري من حيث وقفت ✓' : 'Resumed your in-progress call ✓')
      } else {
        // Reconcile: the call finished/was cancelled elsewhere → stale point.
        clearCheckpoint(teacherId, CK.CALL_QUEUE)
      }
    })()
    return () => { alive = false }
  }, [teacherId, ws.callQueueEnabled, myUid, isArabic])

  // ── actions ───────────────────────────────────────────────────────────────
  const claimNext = async () => {
    if (busy || active) return
    setBusy('claim')
    try {
      const { data, error } = await supabase.rpc('claim_next_call', { p_teacher: teacherId })
      if (error) throw error
      if (data && data.id) {
        setActive(data)
        setResultNote(data.last_result_note || '')
        // Checkpoint: صيانة نقطة الاستئناف طوال المكالمة.
        saveCheckpoint(teacherId, CK.CALL_QUEUE, { activeId: data.id, phone: data.contact_phone, name: data.contact_name }, { position: 1 })
        refresh()
      } else {
        ws.showToast?.(isArabic ? 'مفيش مكالمات في الانتظار' : 'No pending calls', 'info')
      }
    } catch (e) {
      ws.showToast?.(isArabic ? `تعذر بدء الاتصال: ${e?.message || ''}` : `Could not claim a call: ${e?.message || ''}`, 'error')
    } finally { setBusy('') }
  }

  const finishActive = async (status) => {
    if (!active || busy) return
    setBusy(status)
    try {
      const patch = {
        status,
        last_result_note: resultNote.trim() || null,
        updated_at: new Date().toISOString(),
      }
      if (['completed', 'failed', 'cancelled'].includes(status)) patch.completed_at = new Date().toISOString()
      const { error } = await supabase.from('call_queue')
        .update(patch)
        .eq('id', active.id)
        .eq('claimed_by', myUid || active.claimed_by) // فقط مالك الحجز يكمّل
      if (error) throw error
      clearCheckpoint(teacherId, CK.CALL_QUEUE)
      setActive(null)
      setResultNote('')
      refresh()
      ws.showToast?.(isArabic ? 'تم تسجيل النتيجة ✓' : 'Result recorded ✓', 'success')
    } catch (e) {
      ws.showToast?.(isArabic ? `تعذر تسجيل النتيجة: ${e?.message || ''}` : `Could not record the result: ${e?.message || ''}`, 'error')
    } finally { setBusy('') }
  }

  const releaseActive = async () => {
    if (!active || busy) return
    setBusy('release')
    try {
      const { error } = await supabase.from('call_queue')
        .update({ status: 'pending', claimed_by: null, claimed_at: null, updated_at: new Date().toISOString() })
        .eq('id', active.id)
        .eq('claimed_by', myUid || active.claimed_by)
      if (error) throw error
      clearCheckpoint(teacherId, CK.CALL_QUEUE)
      setActive(null)
      setResultNote('')
      refresh()
    } catch (e) {
      ws.showToast?.(isArabic ? `تعذر الإرجاع للقائمة: ${e?.message || ''}` : `Could not release: ${e?.message || ''}`, 'error')
    } finally { setBusy('') }
  }

  const rowAction = async (row, action) => {
    setBusy(row.id + action)
    try {
      if (action === 'retry') {
        const { error } = await supabase.from('call_queue')
          .update({ status: 'pending', claimed_by: null, claimed_at: null, updated_at: new Date().toISOString() })
          .eq('id', row.id)
        if (error) throw error
      } else if (action === 'cancel') {
        const { error } = await supabase.from('call_queue')
          .update({ status: 'cancelled', completed_at: new Date().toISOString(), updated_at: new Date().toISOString() })
          .eq('id', row.id)
        if (error) throw error
      } else if (action === 'remove') {
        const ok = await ui.askConfirm(isArabic ? 'حذف هذا السجل من قائمة الاتصال؟' : 'Remove this record from the calling queue?', { danger: true, confirmLabel: isArabic ? 'حذف' : 'Remove' })
        if (!ok) return
        const { error } = await supabase.from('call_queue').delete().eq('id', row.id)
        if (error) throw error
      }
      refresh()
    } catch (e) {
      ws.showToast?.(isArabic ? `تعذر تنفيذ الإجراء: ${e?.message || ''}` : `Action failed: ${e?.message || ''}`, 'error')
    } finally { setBusy('') }
  }

  // ── enqueue picker (add students to the queue) ────────────────────────────
  const pickerCandidates = useMemo(() => {
    const q = normalizeArabicSearch(pickerSearch || '')
    return (ws.students || [])
      .map((s) => ({ s }))
      .filter(({ s }) => !q || normalizeArabicSearch([s.name, s.code, s.phone, s.parent_phone].filter(Boolean).join(' ')).includes(q))
  }, [ws.students, pickerSearch])

  const enqueuePicked = async () => {
    const list = (ws.students || []).filter((s) => pickerPicked.has(s.id))
    if (!list.length) return
    setBusy('enqueue')
    const res = await ws.enqueueCalls(list, { prefer: callPref })
    setBusy('')
    if (res?.ok) { setShowPicker(false); setPickerPicked(new Set()); refresh() }
  }

  // ── derived ───────────────────────────────────────────────────────────────
  const { pending, inProgress, done } = useMemo(() => groupQueueRows(rows), [rows])
  const pendingCount = pending.length
  const liveCount = pendingCount + inProgress.length

  // ── PENDING ACTIONS (owner live-review item 2) ────────────────────────────
  // Same computation as the Home dashboard's «إجراءات معلقة» stat, exploded
  // into actionable per-student rows: an open session contributes its
  // UNRECORDED students, a scheduled-but-not-started session contributes ALL
  // its students, a completed session contributes nothing. This is what makes
  // the Calls page and the dashboard count agree — an empty list next to a
  // non-zero pending count was the reported bug.
  const pendingActions = useMemo(() => {
    const d = new Date()
    const today = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`
    const weekday = d.getDay()
    const coversToday = (l) => l?.session_date === today || (Array.isArray(l?.extra_dates) && l.extra_dates.includes(today))
    // Groups scheduled today — same three sources the Home pipeline uses.
    const names = []
    const pushName = (n) => { if (n && !names.includes(n)) names.push(n) }
    ;(ws.groupSchedule || []).forEach((r) => { if (Number(r.weekday) === weekday) pushName(r.group_name) })
    Object.entries(ws.groupMeta || {}).forEach(([g, m]) => { if (m && m.day !== undefined && m.day !== '' && Number(m.day) === weekday) pushName(g) })
    ;(ws.lessonSessions || []).forEach((l) => { if (coversToday(l)) pushName(l.group_name) })
    // Attendance rows per today's lesson (latest wins) — same cache the
    // dashboard reads, so both counts move together in realtime.
    const out = []
    for (const groupName of names) {
      const lesson = (ws.lessonSessions || []).find((l) => l.group_name === groupName && coversToday(l))
      if (lesson?.status === 'completed') continue
      const groupStudents = (ws.students || []).filter((s) => studentInGroup(s, groupName))
      if (!groupStudents.length) continue
      const byStudent = {}
      if (lesson) {
        ;(ws.allAttendance || []).forEach((r) => { if (r.lesson_session_id === lesson.id && !byStudent[r.student_id]) byStudent[r.student_id] = r })
      }
      const scheduledRow = (ws.groupSchedule || []).find((g) => g.group_name === groupName && Number(g.weekday) === weekday)
      const time = scheduledRow?.lesson_time || ws.groupMeta?.[groupName]?.time || ''
      for (const s of groupStudents) {
        const att = byStudent[s.id]?.status || 'لم يرصد'
        if (att === 'حاضر' || att === 'غائب') continue
        out.push({
          student: s,
          groupName,
          lessonId: lesson?.id || null,
          phone: resolveContactPhone(s)?.phone || '',
          contactKind: resolveContactPhone(s)?.kind || 'auto',
          reason: lesson
            ? (isArabic ? 'حضوره لم يُرصد في حصة اليوم — سجل حضوره أو اتصل للاستئناس' : 'Attendance not recorded in today’s session — mark it or call')
            : (isArabic ? `حصة ${groupName} لسه متبدأتش${time ? ` — موعدها ${String(time).slice(0, 5)}` : ''} — الحضور لسه مترصدش` : `Today’s ${groupName} session hasn’t started yet — attendance still unrecorded`),
        })
      }
    }
    return out
  }, [ws.groupSchedule, ws.groupMeta, ws.lessonSessions, ws.allAttendance, ws.students, isArabic])

  const enqueuePending = async (row) => {
    setBusy('pending-' + row.student.id)
    try {
      // enqueueCalls reports duplicates/no-phone with its own toast — here we
      // only refresh the queue view so the new row appears immediately.
      const res = await ws.enqueueCalls([row.student], { prefer: 'auto' })
      if (res?.ok) refresh()
    } finally { setBusy('') }
  }


  const nameOf = (uid) => {
    if (!uid) return ''
    if (uid === myUid) return isArabic ? 'أنت' : 'You'
    return isArabic ? 'عضو الفريق' : 'Team member'
  }

  const RowCard = ({ row }) => {
    const acts = allowedCallActions(row, myUid)
    const m = STATUS_META[row.status] || STATUS_META.pending
    return (
      <div className="nk-row !flex-wrap items-start" style={{ borderColor: row.status === 'in_progress' ? m.color : undefined }}>
        <div className="min-w-0 flex-1">
          <div className="flex items-center gap-2">
            <b className="truncate" style={{ color: 'var(--fg)' }}>{row.contact_name || '—'}</b>
            <StatusChip status={row.status} />
          </div>
          <div className="mt-1 flex flex-wrap items-center gap-x-3 gap-y-1 text-[.72rem] text-fg-muted">
            <a href={`tel:+${row.contact_phone}`} dir="ltr" className="font-bold text-fg underline-offset-4 hover:underline">{formatWhatsAppPhone(row.contact_phone)}</a>
            <span className="nk-pill nk-pill-neutral">{contactKindLabel(row.contact_kind, isArabic)}</span>
            {row.attempts > 1 && <span>· {isArabic ? `محاولة ${row.attempts}` : `attempt ${row.attempts}`}</span>}
            {row.claimed_by && row.status === 'in_progress' && <span>· {nameOf(row.claimed_by)}</span>}
            {row.last_result_note && <span className="truncate max-w-[240px]" title={row.last_result_note}>· {row.last_result_note}</span>}
          </div>
        </div>
        <div className="flex flex-wrap items-center gap-1.5">
          {acts.claim && (
            <button className="btn-navy !min-h-0 rounded-lg px-3 py-1.5 text-[.7rem] font-extrabold" disabled={Boolean(busy) || Boolean(active)} onClick={claimNext}>
              <Icon name="phone" size={13} style={{ marginInlineEnd: 4, verticalAlign: '-0.15em' }} />{isArabic ? 'ابدأ الاتصال' : 'Start call'}
            </button>
          )}
          {acts.retry && (
            <button className="btn-ghost !min-h-0 rounded-lg px-3 py-1.5 text-[.7rem] font-extrabold" disabled={Boolean(busy)} onClick={() => rowAction(row, 'retry')}>
              <Icon name="refresh-cw" size={13} style={{ marginInlineEnd: 4, verticalAlign: '-0.15em' }} />{isArabic ? 'إعادة محاولة' : 'Retry'}
            </button>
          )}
          {acts.cancel && (
            <button className="btn-ghost !min-h-0 rounded-lg px-3 py-1.5 text-[.7rem] font-extrabold" disabled={Boolean(busy)} onClick={() => rowAction(row, 'cancel')}>
              <Icon name="x" size={13} />{isArabic ? 'إلغاء' : 'Cancel'}
            </button>
          )}
          {acts.remove && (
            <button className="btn-ghost !min-h-0 rounded-lg px-2 py-1.5 text-[.7rem] font-extrabold" disabled={Boolean(busy)} onClick={() => rowAction(row, 'remove')} aria-label={isArabic ? 'حذف' : 'Remove'}>
              <Icon name="trash" size={13} />
            </button>
          )}
        </div>
      </div>
    )
  }

  // PENDING ACTIONS section — computed from workspace state only (no
  // call_queue dependency), so it renders even when the migration probe
  // failed. Rows: student, phone (اتصال + واتساب), reason, and the two
  // follow-up actions: open the session, or add to the server queue.
  const pendingSection = (
    <div className="glass-card mb-4 p-4" data-tour="pending-actions">
      <div className="flex flex-wrap items-center justify-between gap-2 mb-2">
        <h2 className="m-0 text-[.9rem] font-black">
          {isArabic ? `إجراءات معلقة (${pendingActions.length}) — نفس عدّ الرئيسية` : `Pending actions (${pendingActions.length}) — matches Home`}
        </h2>
        {pendingActions.length > 0 && (
          <button
            className="btn-gold !min-h-0 rounded-lg px-3 py-1.5 text-[.7rem] font-extrabold"
            disabled={Boolean(busy)}
            onClick={async () => { setBusy('pending-all'); try { const res = await ws.enqueueCalls(pendingActions.filter((r) => r.phone).map((r) => r.student), { prefer: 'auto' }); if (res?.ok) refresh() } finally { setBusy('') } }}
            title={isArabic ? 'إضافة كل الإجراءات دي لقائمة الاتصال بالترتيب' : 'Add all of these to the calling queue in order'}
          >
            <Icon name="user-plus" size={13} style={{ marginInlineEnd: 4, verticalAlign: '-0.15em' }} />{isArabic ? 'إضافة الكل للقائمة' : 'Add all to queue'}
          </button>
        )}
      </div>
      <p className="text-[.72rem] text-fg-muted mt-0 mb-3">
        {isArabic
          ? 'اللي بتعدادهم الرئيسية كإجراءات معلقة — نفس القايمة هنا بإجراءات: اتصال، واتساب، فتح الحصة، أو إضافتهم لقائمة الاتصال.'
          : 'The same actions Home counts as pending — here each one is callable, messageable, or addable to the queue.'}
      </p>
      {pendingActions.length === 0 ? (
        <p className="m-0 text-[.8rem] text-fg-muted">{isArabic ? 'مفيش إجراءات معلقة النهارده ✓' : 'No pending actions today ✓'}</p>
      ) : (
        <div className="grid gap-2">
          {pendingActions.map((row) => (
            <div key={row.student.id} className="nk-row !flex-wrap items-start">
              <div className="min-w-0 flex-1">
                <div className="flex flex-wrap items-center gap-2">
                  <b className="truncate" style={{ color: 'var(--fg)' }}>{row.student.name}</b>
                  <span className="nk-pill nk-pill-neutral">{row.groupName}</span>
                </div>
                <div className="mt-1 flex flex-wrap items-center gap-x-3 gap-y-1 text-[.72rem] text-fg-muted">
                  {row.phone
                    ? <a href={`tel:+${row.phone}`} dir="ltr" className="font-bold text-fg underline-offset-4 hover:underline">{formatWhatsAppPhone(row.phone)}</a>
                    : <span>{isArabic ? 'بلا رقم متاح' : 'no phone'}</span>}
                  {row.contactKind && row.contactKind !== 'auto' && <span className="nk-pill nk-pill-neutral">{contactKindLabel(row.contactKind, isArabic)}</span>}
                  <span className="truncate max-w-[320px]" title={row.reason}>· {row.reason}</span>
                </div>
              </div>
              <div className="flex flex-wrap items-center gap-1.5">
                {row.phone && (
                  <>
                    <a href={`tel:+${row.phone}`} className="btn-navy !min-h-0 rounded-lg px-3 py-1.5 text-[.7rem] font-extrabold">
                      <Icon name="phone" size={13} style={{ marginInlineEnd: 4, verticalAlign: '-0.15em' }} />{isArabic ? 'اتصال' : 'Call'}
                    </a>
                    <a href={buildWhatsAppUrl(row.phone, '')} target="_blank" rel="noreferrer" className="btn-ghost !min-h-0 rounded-lg px-3 py-1.5 text-[.7rem] font-extrabold">
                      <Icon name="message-circle" size={13} />{isArabic ? 'واتساب' : 'WhatsApp'}
                    </a>
                  </>
                )}
                {row.lessonId && (
                  <button className="btn-ghost !min-h-0 rounded-lg px-3 py-1.5 text-[.7rem] font-extrabold" onClick={() => ui.openSession({ groupId: row.groupName })}>
                    {isArabic ? 'افتح الحصة' : 'Open session'}
                  </button>
                )}
                <button
                  className="btn-gold !min-h-0 rounded-lg px-3 py-1.5 text-[.7rem] font-extrabold"
                  disabled={Boolean(busy)}
                  onClick={() => enqueuePending(row)}
                  title={isArabic ? 'إضافته لقائمة الاتصال المحفوظة على السيرفر' : 'Add to the server-side calling queue'}
                >
                  {busy === 'pending-' + row.student.id ? '⏳' : <><Icon name="plus" size={13} style={{ marginInlineEnd: 4, verticalAlign: '-0.15em' }} />{isArabic ? 'للقائمة' : 'Queue'}</>}
                </button>
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  )

  if (!ws.callQueueEnabled) {
    return (
      <div className="p-4 pb-24 lg:pb-8">
        {pendingSection}
        <div className="nk-notice" style={{ background: 'var(--warn-bg, rgba(245,158,11,.12))', borderColor: 'var(--warn-border, rgba(245,158,11,.35))', color: 'var(--warn-strong, #b45309)' }}>
          <b>{isArabic ? 'قائمة الاتصال المحفوظة مش متاحة بعد' : 'Server-side calling queue is not available yet'}</b>
          <p className="m-0 mt-1 text-[.8rem] leading-6">
            {isArabic
              ? 'لازم تشغيل migration 068 في Supabase (SQL Editor) الأول — بعدها القايمة المحفوظة تشتغل تلقائيًا من غير أي خطوة تانية. الإجراءات المعلقة فوق شغالة عادي.'
              : 'Run migration 068 in the Supabase SQL Editor first — the saved queue lights up automatically afterwards. The pending actions above work regardless.'}
          </p>
        </div>
      </div>
    )
  }

  return (
    <div className="p-4 pb-24 lg:pb-8">
      <div className="flex flex-wrap items-center justify-between gap-2 mb-4">
        <h1 className="text-lg font-black m-0">{isArabic ? 'قائمة الاتصال' : 'Calling queue'}</h1>
        <div className="flex flex-wrap gap-2">
          <button className="btn-ghost rounded-xl px-3 py-2 text-[.75rem] font-extrabold" onClick={refresh} title={isArabic ? 'تحديث' : 'Refresh'}>
            <Icon name="refresh-cw" size={14} style={{ verticalAlign: '-0.15em' }} /> {isArabic ? 'تحديث' : 'Refresh'}
          </button>
          <button className="btn-gold rounded-xl px-4 py-2.5 text-[.78rem] font-extrabold" onClick={() => { setShowPicker((v) => !v); setPickerPicked(new Set()) }}>
            <Icon name="user-plus" size={15} style={{ marginInlineEnd: 5, verticalAlign: '-0.2em' }} />{isArabic ? 'إضافة طلاب للقائمة' : 'Add students'}
          </button>
        </div>
      </div>

      {resumedNotice && (
        <div className="nk-notice mb-3" role="status" style={{ background: 'var(--info-bg, rgba(37,99,235,.1))', borderColor: 'var(--info-border, rgba(37,99,235,.35))', color: 'var(--info-strong, #2563eb)' }}>
          {resumedNotice}
        </div>
      )}

      {/* PENDING ACTIONS — the dashboard's «إجراءات معلقة» as actionable rows */}
      {pendingSection}

      {/* Active call panel — the ONLY place a call can be marked completed */}
      {active && (
        <div className="glass-card mb-4 p-4" style={{ borderColor: 'var(--info-border, rgba(37,99,235,.35))' }}>
          <div className="flex items-center justify-between gap-2">
            <div className="min-w-0">
              <p className="m-0 text-[.7rem] font-bold" style={{ color: STATUS_META.in_progress.color }}>{isArabic ? 'اتصال جارٍ' : 'Call in progress'}</p>
              <h3 className="m-0 mt-0.5 truncate text-base font-black">{active.contact_name}</h3>
            </div>
            <StatusChip status="in_progress" />
          </div>
          <div className="mt-2 flex flex-wrap items-center gap-2 text-[.78rem]">
            <a href={`tel:+${active.contact_phone}`} className="btn-navy rounded-xl px-4 py-2.5 text-[.78rem] font-extrabold" style={{ minWidth: 150 }}>
              <Icon name="phone-call" size={14} style={{ marginInlineEnd: 5, verticalAlign: '-0.15em' }} />
              <span dir="ltr">{formatWhatsAppPhone(active.contact_phone)}</span>
            </a>
            <a href={buildWhatsAppUrl(active.contact_phone, '')} target="_blank" rel="noreferrer" className="btn-ghost rounded-xl px-3 py-2.5 text-[.75rem] font-extrabold">
              <Icon name="message-circle" size={14} style={{ marginInlineEnd: 4, verticalAlign: '-0.15em' }} />{isArabic ? 'واتساب' : 'WhatsApp'}
            </a>
            <span className="nk-pill nk-pill-neutral">{contactKindLabel(active.contact_kind, isArabic)}</span>
          </div>
          <textarea
            value={resultNote}
            onChange={(e) => setResultNote(e.target.value)}
            rows={2}
            placeholder={isArabic ? 'ملاحظة عن المكالمة (اختياري) — بتتحفظ مع النتيجة' : 'Call note (optional) — stored with the result'}
            className="glass-input mt-3 w-full rounded-xl border border-subtle px-3 py-2 text-sm outline-none focus:border-brand-gold"
          />
          <div className="mt-3 flex flex-wrap gap-2">
            <button className="btn-navy flex-1 rounded-xl px-4 py-3 text-[.8rem] font-black" disabled={Boolean(busy)} onClick={() => finishActive('completed')}>
              <Icon name="check" size={15} style={{ marginInlineEnd: 5, verticalAlign: '-0.15em' }} />{isArabic ? 'تم الاتصال ✓' : 'Call completed'}
            </button>
            <button className="btn-danger flex-1 rounded-xl px-4 py-3 text-[.8rem] font-black" disabled={Boolean(busy)} onClick={() => finishActive('failed')}>
              <Icon name="alert-circle" size={15} style={{ marginInlineEnd: 5, verticalAlign: '-0.15em' }} />{isArabic ? 'ما ردّش' : 'No answer'}
            </button>
            <button className="btn-ghost rounded-xl px-4 py-3 text-[.78rem] font-extrabold" disabled={Boolean(busy)} onClick={() => finishActive('cancelled')}>
              {isArabic ? 'إلغاء' : 'Cancel'}
            </button>
            <button className="btn-ghost rounded-xl px-4 py-3 text-[.78rem] font-extrabold" disabled={Boolean(busy)} onClick={releaseActive} title={isArabic ? 'إرجاعه للقائمة بترتيبه' : 'Back to queue'}>
              {isArabic ? 'إرجاع للقائمة' : 'Release'}
            </button>
          </div>
        </div>
      )}

      {/* Add-students picker */}
      {showPicker && (
        <div className="glass-card mb-4 p-4">
          <div className="flex items-center justify-between gap-2 mb-2">
            <h3 className="m-0 text-sm font-black">{isArabic ? 'اختار الطلاب — هيضافوا برقمهم المتاح (الطالب أو ولي الأمر)' : 'Pick students — their available number is used'}</h3>
            <button className="btn-ghost !min-h-0 rounded-lg px-2 py-1" onClick={() => setShowPicker(false)} aria-label="إغلاق"><Icon name="x" size={14} /></button>
          </div>
          <div className="flex flex-wrap items-center gap-2 mb-2" role="group" aria-label="الأرقام المستخدمة">
            <span className="text-[.72rem] font-bold text-fg-muted">الأرقام المستخدمة:</span>
            {[['student', 'أرقام الطلاب'], ['parent', 'أولياء الأمور'], ['auto', 'المتاح أولًا']].map(([key, label]) => (
              <button
                key={key}
                onClick={() => setCallPref(key)}
                aria-pressed={callPref === key}
                className={callPref === key ? 'nk-att-chip nk-att-chip--on' : 'nk-att-chip'}
              >
                {label}
              </button>
            ))}
          </div>
          <input
            className="glass-input rounded-xl px-3.5 py-2.5 text-sm w-full mb-2"
            placeholder={isArabic ? 'بحث بالاسم أو الكود أو الرقم...' : 'Search name / code / phone...'}
            value={pickerSearch}
            onChange={(e) => setPickerSearch(e.target.value)}
          />
          <div className="grid max-h-64 gap-1.5 overflow-y-auto">
            {pickerCandidates.map(({ s }) => (
              <label key={s.id} className="nk-row flex cursor-pointer items-center gap-2 !py-2">
                <input
                  type="checkbox"
                  className="h-4 w-4 cursor-pointer accent-[var(--brand-gold)]"
                  checked={pickerPicked.has(s.id)}
                  onChange={() => setPickerPicked((prev) => {
                    const n = new Set(prev)
                    if (n.has(s.id)) n.delete(s.id); else n.add(s.id)
                    return n
                  })}
                />
                <span className="min-w-0 flex-1 truncate text-[.8rem] font-bold">{s.name}</span>
                <span className="text-[.68rem] text-fg-muted" dir="ltr">{formatWhatsAppPhone(s.phone || s.parent_phone) || (isArabic ? 'بلا رقم' : 'no phone')}</span>
              </label>
            ))}
            {!pickerCandidates.length && <p className="m-0 text-[.75rem] text-fg-muted">{isArabic ? 'مفيش نتايج' : 'No matches'}</p>}
          </div>
          <div className="mt-3 flex items-center justify-between gap-2">
            <span className="text-[.7rem] text-fg-muted">{pickerPicked.size} {isArabic ? 'محدد' : 'selected'}</span>
            <button className="btn-navy rounded-xl px-4 py-2.5 text-[.78rem] font-extrabold" disabled={!pickerPicked.size || Boolean(busy)} onClick={enqueuePicked}>
              {busy === 'enqueue' ? '⏳' : <><Icon name="plus" size={14} style={{ marginInlineEnd: 4, verticalAlign: '-0.2em' }} />{isArabic ? 'إضافة للقائمة' : 'Add to queue'}</>}
            </button>
          </div>
        </div>
      )}

      {/* Filters */}
      <div className="nk-att-chips mb-3">
        {[['live', isArabic ? `القائمة الحية (${liveCount})` : `Live (${liveCount})`], ['done', isArabic ? `المكتمل (${done.length})` : `Finished (${done.length})`]].map(([key, label]) => (
          <button key={key} onClick={() => setFilter(key)} aria-pressed={filter === key} className={filter === key ? 'nk-att-chip nk-att-chip--on' : 'nk-att-chip'}>
            {label}
          </button>
        ))}
      </div>

      {loading ? (
        <p className="text-[.8rem] text-fg-muted">{isArabic ? 'جاري التحميل…' : 'Loading…'}</p>
      ) : filter === 'live' ? (
        <>
          {inProgress.length > 0 && (
            <>
              <h2 className="mb-2 text-[.78rem] font-black text-fg-muted">{isArabic ? 'جاري الاتصال الآن' : 'In progress'}</h2>
              <div className="grid gap-2">{inProgress.map((r) => <RowCard key={r.id} row={r} />)}</div>
            </>
          )}
          <h2 className="mb-2 mt-4 text-[.78rem] font-black text-fg-muted">{isArabic ? `في الانتظار (${pendingCount}) — بالترتيب` : `Pending (${pendingCount}) — in order`}</h2>
          {pending.length
            ? <div className="grid gap-2">{pending.map((r) => <RowCard key={r.id} row={r} />)}</div>
            : <p className="text-[.8rem] text-fg-muted">{isArabic ? 'القائمة فاضية — ضيف طلاب وابدأ.' : 'Queue is empty — add students and start.'}</p>}
        </>
      ) : (
        <>
          <h2 className="mb-2 text-[.78rem] font-black text-fg-muted">{isArabic ? 'المكتمل / الفاشل / الملغي' : 'Completed / failed / cancelled'}</h2>
          {done.length
            ? <div className="grid gap-2">{done.map((r) => <RowCard key={r.id} row={r} />)}</div>
            : <p className="text-[.8rem] text-fg-muted">{isArabic ? 'مفيش سجلات بعد.' : 'Nothing here yet.'}</p>}
        </>
      )}
    </div>
  )
}
