import Icon from './icons'
import { useEffect, useMemo, useRef, useState } from 'react'
import Modal from './Modal'
import { buildWhatsAppUrl, contactKindLabel, formatWhatsAppPhone } from '../lib/helpers'
import { buildQRWhatsAppUrl } from '../lib/qrPdfWhatsApp'

const BATCH_SIZE = 100
const BATCH_PAUSE_MS = 2500
const DOUBLE_TAP_MS = 1200
const RESEND_ARM_MS = 4000

const STATUS_LABEL = {
  pending: 'لم يُرسل بعد',
  sent: 'تم الإرسال ✓',
  skipped: 'تم التخطي',
}

const statusPill = (s) => {
  if (s === 'sent') return 'bg-[#25D366]/15 text-[#0d7a43] border border-[#25D366]/40'
  if (s === 'skipped') return 'bg-amber-400/10 text-amber-300 border border-amber-400/30'
  return 'bg-white/5 text-fg-muted border border-subtle'
}

/**
 * Message queue — one student at a time.
 *
 * OWNER RULE (absence-report fix, 2026-12): أي زرار بيفتح واتساب ميتعاملش
 * أبدًا كأنه «خلص» وميتحركش القائمة لوحدها. ضغطة «إرسال» بتفتح واتساب للطالب
 * الحالي بس وبتعلّمه «تم الإرسال» والشاشة بتقعد على نفس الطالب — التنقل بيحصل
 * بأمر صريح بس («التالي» / «تخطي» / شريط الحالات). العناصر بتتحول لحالات ظاهرة
 * (تم الإرسال / تم التخطي / لم يُرسل بعد) مع عداد، ورجوع للسابق وإعادة إرسال
 * بضغطتين مقصودتين (مفيش رسالة مكررة بالغلط)، وملخص في الآخر مطابق للواقع.
 *
 * Fixed history: Round 4 (iOS) — the send button is a REAL <a href> element
 * (never window.open, popup blocker can't eat it). Queue-resilience round —
 * the batch survives reloads (localStorage via UIContext), dismissal only via
 * explicit ✕ / إيقاف. 44l — admin renewal receipts reuse it verbatim.
 */
export default function MessageQueueModal({
  open, onClose, queue, index, status,
  onMarkSent, onSkip, onMove, onJump, onFinish, onEditMessage, sentKeys,
}) {
  const [failed, setFailed] = useState(false)
  const [pauseUntil, setPauseUntil] = useState(0)
  const [remainingPause, setRemainingPause] = useState(0)
  const [pendingForward, setPendingForward] = useState(null) // 'next' | 'skip' deferred across the batch pause
  // Was this batch resumed mid-way (the teacher already handled some items)?
  const [resumed, setResumed] = useState(false)
  // Summary view (final report): إجمالي / اتبعت / اتخطى / لسه + per-item list.
  const [view, setView] = useState('item') // 'item' | 'summary'
  // Double-press guard: same-tap storms never double-mark or double-open.
  const lastTapRef = useRef(0)
  // Re-send arming: on an already-sent item the FIRST tap only arms the
  // button (no WhatsApp open, no duplicate); a second deliberate tap opens.
  const [rearmUntil, setRearmUntil] = useState(0)
  // PER-ITEM EDIT (owner request: "نقدر نعدل أسطر عليه"): null = untouched.
  const [editedText, setEditedText] = useState(null)
  const [editing, setEditing] = useState(false)

  const st = (status || [])[index] || 'pending'
  const isLast = index >= queue.length - 1

  useEffect(() => {
    setFailed(false)
    setPauseUntil(0)
    setRemainingPause(0)
    setPendingForward(null)
    setEditedText(null)
    setEditing(false)
    setRearmUntil(0)
    setView('item')
  }, [index, open])

  // Re-send arm expires on its own.
  useEffect(() => {
    if (!rearmUntil) return undefined
    const t = window.setTimeout(() => setRearmUntil(0), Math.max(0, rearmUntil - Date.now()))
    return () => window.clearTimeout(t)
  }, [rearmUntil])

  // When the queue first becomes visible with prior progress, tell the
  // teacher it continued from where it stopped (reload / إيقاف → استكمال).
  useEffect(() => {
    if (open && index > 0) setResumed(true)
    if (!open) setResumed(false)
  }, [open, index])

  // Every item handled → land on the summary ONCE (the transition moment).
  // Marking the last student sent does NOT skip ahead mid-queue; and after
  // this one-time switch the teacher can still go back via السابق/الشريط to
  // review or re-send — we never fight their navigation.
  const summarizedRef = useRef(false)
  useEffect(() => {
    if (!open) { summarizedRef.current = false; return }
    if (summarizedRef.current) return
    const allHandled = (status || []).length > 0 && status.every((s) => s && s !== 'pending')
    if (allHandled) {
      summarizedRef.current = true
      setView('summary')
    }
  }, [open, status])

  useEffect(() => {
    if (!pauseUntil) return undefined
    const timer = window.setInterval(() => {
      const left = Math.max(0, pauseUntil - Date.now())
      setRemainingPause(left)
      if (!left) {
        window.clearInterval(timer)
        setPauseUntil(0)
        const pf = pendingForward
        setPendingForward(null)
        if (pf === 'next') onMove?.(1)
        else if (pf === 'skip') onSkip?.()
      }
    }, 250)
    return () => window.clearInterval(timer)
  }, [pauseUntil, pendingForward, onMove, onSkip])

  const sentCount = useMemo(() => (status || []).filter((s) => s === 'sent').length, [status])
  const skippedCount = useMemo(() => (status || []).filter((s) => s === 'skipped').length, [status])
  const pendingCount = useMemo(() => (status || []).filter((s) => !s || s === 'pending').length, [status])

  // HOT FIX (crash NK: "Cannot access '_e' before initialization", Android/iOS
  // boot): SummaryView is rendered by the EARLY RETURNS below — before the
  // consts further down were initialized. A device that resumes a persisted
  // queue with every item already handled lands straight on the summary at
  // boot, SummaryView evaluated onClick={reviewPending}, and the whole app
  // crashed inside the boundary. reviewPending only reads props + setView, so
  // it is safe (and now guaranteed) to exist before any early return.
  const reviewPending = () => {
    const firstPending = (status || []).findIndex((s) => !s || s === 'pending')
    const target = firstPending >= 0 ? firstPending : 0
    setView('item')
    onJump?.(target)
  }

  if (!open || !queue.length) return null
  // Resumed legacy state where the pointer went past the end → summary only.
  if (index >= queue.length) return <SummaryView />
  if (view === 'summary') return <SummaryView />

  const item = queue[index]
  const isBatchBoundary = (index + 1) % BATCH_SIZE === 0 && index + 1 < queue.length
  // QR items build their link from the TEMPLATE ({studentName}/{link} inside
  // buildQRWhatsAppUrl), so free-text editing doesn't apply to them — the
  // edit affordance is for the real message items (session reports,
  // welcome, announcements).
  const canEdit = !item.qrUrl
  const currentMessage = editedText !== null ? editedText : (item.message || '')
  const wasEdited = editedText !== null && editedText !== (item.message || '')

  const startEditing = () => {
    setEditedText(currentMessage)
    setEditing(true)
  }
  const changeMessage = (text) => {
    setEditedText(text)
    onEditMessage?.(index, text)
  }
  const revertMessage = () => {
    setEditedText(null)
    setEditing(false)
    onEditMessage?.(index, item.message || '')
  }

  // Precomputed wa.me URL for THIS item. QR items go through the secure-link
  // validation; plain message items are built directly (from the possibly
  // edited text).
  const waHref = item.qrUrl
    ? buildQRWhatsAppUrl(item.phone, item.student.name, item.qrUrl, item.template)
    : buildWhatsAppUrl(item.phone, currentMessage)

  // INLINE CALL BUTTON (owner request): dials the SAME resolved number this
  // item would message, via tel: — never touches queue state. QA 2026-12: the
  // href used to be the bare «+20…» string, so the browser resolved it as a
  // path on the site (https://<site>/+20… → 404). It must be a tel: URI.
  const telNumber = formatWhatsAppPhone(item.phone)
  const telHref = telNumber ? `tel:${telNumber}` : ''

  // Forward navigation request — crossing a batch boundary takes the short
  // protective pause first, THEN executes the EXPLICIT action the teacher
  // asked for. Nothing here ever fires without a user command.
  const requestForward = (kind) => {
    if (pauseUntil) return
    const atBoundary = (index + 1) % BATCH_SIZE === 0 && index + 1 < queue.length
    if (atBoundary) {
      setPendingForward(kind)
      setPauseUntil(Date.now() + BATCH_PAUSE_MS)
      setRemainingPause(BATCH_PAUSE_MS)
      return
    }
    if (kind === 'next') onMove?.(1)
    else onSkip?.()
  }

  // The user tapped the real <a> link. The browser handles the WhatsApp
  // navigation natively — we only MARK the student sent and STAY on them.
  const handleSendTap = (event) => {
    if (!waHref) {
      event.preventDefault()
      setFailed(true)
      return
    }
    if (pauseUntil || pendingForward) {
      event.preventDefault()
      return
    }
    const now = Date.now()
    if (now - lastTapRef.current < DOUBLE_TAP_MS) {
      event.preventDefault() // double-press protection
      return
    }
    lastTapRef.current = now
    if (st === 'sent' && now > rearmUntil) {
      // Already sent this run → the first tap ONLY arms re-send (deliberate
      // second tap required) — no accidental duplicate message, no accidental
      // WhatsApp open.
      event.preventDefault()
      setRearmUntil(now + RESEND_ARM_MS)
      return
    }
    setRearmUntil(0)
    onMarkSent?.() // marks تم الإرسال + logs once — NEVER moves the pointer
  }

  const skip = () => {
    setFailed(false)
    requestForward('skip') // skip = explicit decision: mark + move on
  }
  const goNext = () => {
    if (isLast) { setView('summary'); return }
    requestForward('next')
  }
  const goBack = () => {
    if (pauseUntil || pendingForward) return
    setView('item')
    onMove?.(-1)
  }
  const jumpTo = (i) => {
    if (pauseUntil || pendingForward || i === index) return
    setView('item')
    onJump?.(i)
  }

  const greenButtonClass = 'flex-1 flex items-center justify-center gap-1.5 bg-[#25D366] hover:bg-[#1ebe5b] text-[#06231a] border border-[#25D366] font-black py-2 rounded-lg text-sm transition select-none'

  // 44l: receipts for admin renewals pass name (no student object) — keep the
  // teacher wording for student items and a neutral one for everything else.
  const recipientName = item.student?.name || item.name || ''
  const recipientLabel = item.student ? 'الطالب' : 'المستلم'
  // Idempotency hint (migration 068): this student was already recorded as
  // sent (any device) within the last 24h — the teacher decides, but sees it.
  const recentlySent = Boolean(sentKeys?.has?.(item.key))
  const rearmed = st === 'sent' && rearmUntil > Date.now()

  function SummaryView() {
    const total = queue.length
    const rows = queue.map((it, i) => ({
      i,
      name: it.student?.name || it.name || '',
      st: (status || [])[i] || 'pending',
    }))
    const hasPending = rows.some((r) => r.st === 'pending')
    return (
      <Modal open={open} onClose={onClose} title="ملخص الإرسال" dismissible={false}>
        <div className="grid grid-cols-4 gap-2 mb-4 text-center">
          <div className="glass-input rounded-lg py-2">
            <div className="text-lg font-black">{total}</div>
            <div className="text-[10px] text-fg-muted">الإجمالي</div>
          </div>
          <div className="glass-input rounded-lg py-2 border border-[#25D366]/40">
            <div className="text-lg font-black text-[#25D366]">{sentCount}</div>
            <div className="text-[10px] text-fg-muted">اتبعت</div>
          </div>
          <div className="glass-input rounded-lg py-2 border border-amber-400/30">
            <div className="text-lg font-black text-amber-300">{skippedCount}</div>
            <div className="text-[10px] text-fg-muted">اتخطى</div>
          </div>
          <div className="glass-input rounded-lg py-2 border border-subtle">
            <div className="text-lg font-black text-fg-subtle">{pendingCount}</div>
            <div className="text-[10px] text-fg-muted">لسه</div>
          </div>
        </div>
        <div className="max-h-64 overflow-y-auto mb-4 flex flex-col gap-1.5">
          {rows.map((r) => (
            <div key={r.i} className="flex items-center justify-between gap-2 glass-input rounded-lg px-3 py-2">
              <span className="text-sm font-bold truncate">
                <span className="text-fg-muted font-normal ms-1">{r.i + 1}.</span> {r.name}
              </span>
              <span className="flex items-center gap-2 shrink-0">
                <span className={`text-[10px] font-black px-2 py-0.5 rounded-full ${statusPill(r.st)}`}>{STATUS_LABEL[r.st]}</span>
                <button
                  type="button"
                  onClick={() => { setView('item'); onJump?.(r.i) }}
                  className="text-[11px] font-extrabold underline"
                  style={{ color: 'var(--accent-blue)' }}
                >
                  فتح
                </button>
              </span>
            </div>
          ))}
        </div>
        <div className="flex gap-2">
          <button
            type="button"
            onClick={reviewPending}
            disabled={!hasPending}
            className="flex-1 glass-input hover:bg-white/10 text-fg-subtle font-bold py-2 rounded-lg text-sm disabled:opacity-50"
          >
            مراجعة اللي لسه
          </button>
          <button
            type="button"
            onClick={() => onFinish?.() || onClose?.()}
            className="flex-1 bg-[#25D366]/10 text-[#0d7a43] border border-[#25D366]/40 font-black py-2 rounded-lg text-sm"
          >
            {hasPending ? 'قفل — استكمال بعدين' : 'تمام — قفل القائمة'}
          </button>
        </div>
        <p className="text-[10px] mb-0 mt-2 text-fg-muted">الملخص ده بيطابق اللي حصل فعلًا: كل طالب معلّم بحالته، والرسايل المتسجلة عند السيرفر مش بتتسجل مرتين.</p>
      </Modal>
    )
  }

  return (
    <Modal open={open} onClose={onClose} title={`إرسال — ${index + 1} من ${queue.length}`} dismissible={false}>
      {resumed && (
        <p className="text-[.7rem] mb-2 font-bold" style={{ color: 'var(--accent-blue)' }}>
          استكملنا القائمة من حيث توقفت ✓
        </p>
      )}
      {recentlySent && (
        <p className="text-[.7rem] mb-2 font-bold" style={{ color: 'var(--warn-strong, #b45309)' }}>
          ⚠ تم إرسال رسالة لهذا الطالب خلال آخر 24 ساعة (مسجل عند السيرفر) — راجع قبل الإرسال أو اضغط تخطي.
        </p>
      )}
      {item.archived && (
        <p className="text-[.7rem] mb-2 font-bold" style={{ color: 'var(--accent-blue)' }}>
          ↩ الطالب ده مؤرشف — هيترجع تلقائي في الخلفية لحظة الإرسال، والرسالة هتفتح واتساب عادي من غير أي انتظار.
        </p>
      )}
      <p className="text-sm mb-1">
        <strong>{recipientLabel}:</strong> {recipientName}
        {item.contactKind && item.contactKind !== 'auto' && (
          <span className="nk-pill nk-pill-neutral !text-[.62rem] ms-2 align-middle">{contactKindLabel(item.contactKind)}</span>
        )}
      </p>
      <p className="mb-2 flex items-center gap-2 flex-wrap">
        <span className={`text-[.72rem] font-black px-2 py-0.5 rounded-full ${statusPill(st)}`}>{STATUS_LABEL[st]}</span>
        <span className="text-[.68rem] text-fg-subtle">
          اتبعت <b>{sentCount}</b> · اتخطى <b>{skippedCount}</b> · لسه <b>{pendingCount}</b>
        </span>
        <button
          type="button"
          onClick={() => setView('summary')}
          className="text-[.68rem] font-extrabold underline ms-auto"
          style={{ color: 'var(--accent-blue)' }}
        >
          الملخص
        </button>
      </p>
      {/* STATUS STRIP: كل طالب بحالته في سطر واحد — ضغطة على أي رقم بينقلك
          ليه مباشرة (رجوع وإعادة إرسال مسموحين بأمر صريح). */}
      <div className="flex flex-wrap gap-1 mb-3 max-h-20 overflow-y-auto">
        {queue.map((_, i) => {
          const s = (status || [])[i] || 'pending'
          const current = i === index
          const dot = s === 'sent' ? 'bg-[#25D366]' : s === 'skipped' ? 'bg-amber-400' : 'bg-white/25'
          return (
            <button
              key={i}
              type="button"
              onClick={() => jumpTo(i)}
              title={`${i + 1}. ${queue[i]?.student?.name || queue[i]?.name || ''} — ${STATUS_LABEL[s]}`}
              className={`px-2 py-0.5 rounded-md text-[11px] font-black border transition ${current ? 'border-[#D3B36B] ring-1 ring-[#D3B36B]/60' : 'border-subtle'} bg-white/5 text-fg-subtle hover:bg-white/10`}
            >
              <span className={`inline-block w-1.5 h-1.5 rounded-full me-1 ${dot}`} />
              {i + 1}
            </button>
          )
        })}
      </div>
      {isBatchBoundary && <p className="text-[11px] mb-2 text-amber-300">بعد كل 100 رسالة فيه استراحة قصيرة لحماية WhatsApp والمتصفح — التنقل بيكمّل بعد استراحة {Math.ceil(BATCH_PAUSE_MS / 1000)} ثوانٍ.</p>}
      {remainingPause > 0 && <p className="text-xs font-bold text-amber-300 mb-3">استراحة تلقائية: {Math.ceil(remainingPause / 1000)} ثوانٍ...</p>}
      {canEdit && !editing && (
        <div className="flex items-center justify-between mb-1.5">
          <button type="button" onClick={startEditing} className="text-[11px] font-extrabold underline" style={{ color: 'var(--accent-blue)' }}>
            <Icon name="pencil" size={15} style={{ marginInlineEnd: 6, verticalAlign: '-0.2em' }} />عدّل الرسالة قبل الإرسال
          </button>
          {wasEdited && (
            <button type="button" onClick={revertMessage} className="text-[11px] text-fg-muted underline">
              رجوع للنص الأصلي
            </button>
          )}
        </div>
      )}
      {editing ? (
        <textarea
          value={currentMessage}
          onChange={(e) => changeMessage(e.target.value)}
          rows={8}
          autoFocus
          className="w-full glass-input border border-subtle rounded-lg px-3 py-2 text-xs outline-none focus:border-brand-gold max-h-64 overflow-y-auto mb-2 resize-y"
          aria-label="نص الرسالة"
        />
      ) : (
        <div className="glass-input p-3 rounded text-xs whitespace-pre-line text-fg-subtle max-h-48 overflow-y-auto mb-2">{currentMessage}</div>
      )}
      {editing && (
        <div className="flex items-center justify-between mb-3">
          <p className="text-[11px] text-fg-muted m-0">التعديل بيتطبق على رسالة الطالب ده بس.</p>
          <button type="button" onClick={() => setEditing(false)} className="text-[11px] font-extrabold underline" style={{ color: 'var(--accent-blue)' }}>
            تم ✓
          </button>
        </div>
      )}
      {failed && <p className="text-rose-400 text-xs font-bold mb-3">{item.student ? 'تعذّر تجهيز رسالة واتساب لهذا الطالب — تأكد من رقم الهاتف ثم اضغط تخطي.' : 'تعذّر تجهيز رسالة واتساب لهذا العضو — تأكد من رقم الهاتف ثم اضغط تخطي.'}</p>}
      {st === 'sent' && !rearmed && (
        <p className="text-[.7rem] mb-2 font-bold text-[#0d7a43]">
          ✓ علّمنا الطالب ده «تم الإرسال» — إعادة الإرسال محتاجة ضغطتين مقصودتين عشان مفيش رسالة مكررة بالغلط.
        </p>
      )}
      {rearmed && (
        <p className="text-[.7rem] mb-2 font-bold" style={{ color: 'var(--warn-strong, #b45309)' }}>
          الطالب ده اتعلّم تم الإرسال — لو عايز تفتح واتساب تاني اضغط الزر كمان مرة (تأكيد مقصود).
        </p>
      )}
      <div className="flex gap-2">
        {waHref ? (
          <a
            href={waHref}
            target="_blank"
            rel="noopener noreferrer"
            onClick={handleSendTap}
            className={greenButtonClass}
          >
            {failed ? 'إعادة المحاولة' : rearmed ? 'اضغط تاني لإعادة الإرسال' : st === 'sent' ? 'إعادة الإرسال' : 'إرسال WhatsApp'}
          </a>
        ) : (
          <button type="button" className={`${greenButtonClass} opacity-40 cursor-not-allowed`} disabled>
            إرسال WhatsApp
          </button>
        )}
        {telHref ? (
          <a
            href={telHref}
            title="اتصال على نفس الرقم ده — من غير ما يحرك القائمة"
            className="flex-1 flex items-center justify-center gap-1.5 border border-sky-500/30 bg-sky-500/10 hover:bg-sky-500/20 text-sky-300 font-black py-2 rounded-lg text-sm transition select-none"
          >
            <Icon name="phone-call" size={15} /> اتصال
          </a>
        ) : (
          <button type="button" disabled title="مفيش رقم صحيح للاتصال" className="flex-1 border border-sky-500/20 bg-sky-500/5 text-sky-300/40 font-black py-2 rounded-lg text-sm cursor-not-allowed flex items-center justify-center gap-1.5">
            <Icon name="phone-call" size={15} /> اتصال
          </button>
        )}
        <button type="button" onClick={skip} disabled={!!pauseUntil || !!pendingForward} className="flex-1 glass-input hover:bg-white/10 text-fg-subtle font-bold py-2 rounded-lg text-sm disabled:opacity-50">تخطي</button>
      </div>
      <div className="flex gap-2 mt-2">
        <button type="button" onClick={goBack} disabled={index === 0 || !!pauseUntil || !!pendingForward} className="flex-1 glass-input hover:bg-white/10 text-fg-subtle font-bold py-2 rounded-lg text-sm disabled:opacity-40">
          السابق
        </button>
        <button type="button" onClick={goNext} disabled={!!pauseUntil || !!pendingForward} className="flex-1 glass-input hover:bg-white/10 text-fg-subtle font-black py-2 rounded-lg text-sm disabled:opacity-50">
          {isLast ? 'الملخص' : 'التالي'}
        </button>
        <button type="button" onClick={onClose} className="flex-1 bg-rose-500/10 text-rose-400 border border-rose-500/30 font-bold py-2 rounded-lg text-sm">إيقاف</button>
      </div>
      <p className="text-[10px] mb-0 mt-2 text-fg-muted">
        «إرسال» بيفتح واتساب وبيعلّم الطالب «تم الإرسال» والشاشة بتقعد مكانه — التنقل بـ«التالي» أو «تخطي» أو شريط الأرقام بس. زرار «اتصال» بيفتح تطبيق الهاتف من غير ما يمسّح أو يحرك القائمة.
      </p>
    </Modal>
  )
}
