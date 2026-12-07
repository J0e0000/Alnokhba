import Icon, { hasIcon } from './icons'
import { useEffect, useMemo, useRef, useState } from 'react'
import Modal from './Modal'
import { buildWhatsAppUrl, contactKindLabel, formatWhatsAppPhone } from '../lib/helpers'
import { buildQRWhatsAppUrl } from '../lib/qrPdfWhatsApp'

const BATCH_SIZE = 100
const BATCH_PAUSE_MS = 2500

/**
 * Message queue — one student at a time.
 *
 * Round 4 (iOS fix): the send button is a REAL <a href="{wa.me link}">
 * element, not a button that calls window.open. A link the user taps is
 * browser-native navigation: iOS Safari's popup blocker never applies and
 * WhatsApp always opens.
 *
 * Queue-resilience round: the batch survives reloads (localStorage via
 * UIContext — mobile browsers often reload the dashboard tab after WhatsApp
 * takes the foreground) and the modal is no longer dismissible by a stray
 * backdrop tap: closing happens ONLY via the explicit ✕ / إيقاف buttons.
 * Each item is recorded as sent/skipped so the progress line reflects
 * reality and a resumed batch never makes the teacher guess who already
 * received the message.
 *
 * 44l: the queue is no longer students-only — admin renewal receipts reuse
 * it verbatim. Items WITHOUT item.student render item.name under the
 * neutral label «المستلم» instead of «الطالب» (same send UX, same wa.me
 * handoff, same per-item edit affordance).
 */
export default function MessageQueueModal({ open, onClose, queue, index, status, onAdvance, onEditMessage, sentKeys }) {
  const [failed, setFailed] = useState(false)
  const [pauseUntil, setPauseUntil] = useState(0)
  const [remainingPause, setRemainingPause] = useState(0)
  const pauseTimerRef = useRef(null)
  // Was this batch resumed mid-way (the teacher already handled some items)?
  const [resumed, setResumed] = useState(false)
  // PER-ITEM EDIT (owner request: "نقدر نعدل أسطر عليه"): null = untouched.
  // The WhatsApp link + preview use the edited text the moment it changes,
  // and the edit is persisted into the queue (survives mid-batch reloads).
  const [editedText, setEditedText] = useState(null)
  const [editing, setEditing] = useState(false)

  useEffect(() => {
    setFailed(false)
    setPauseUntil(0)
    setRemainingPause(0)
    setEditedText(null)
    setEditing(false)
  }, [index, open])

  // When the queue first becomes visible with prior progress, tell the
  // teacher it continued from where it stopped (reload / إيقاف → استكمال).
  useEffect(() => {
    if (open && index > 0) setResumed(true)
    if (!open) setResumed(false)
  }, [open, index])

  useEffect(() => {
    if (!pauseUntil) return undefined
    const timer = window.setInterval(() => {
      const left = Math.max(0, pauseUntil - Date.now())
      setRemainingPause(left)
      if (!left) {
        window.clearInterval(timer)
        setPauseUntil(0)
      }
    }, 250)
    return () => window.clearInterval(timer)
  }, [pauseUntil])

  const sentCount = useMemo(() => (status || []).filter((s) => s === 'sent').length, [status])
  const skippedCount = useMemo(() => (status || []).filter((s) => s === 'skipped').length, [status])
  const remainingCount = Math.max(0, queue.length - index)

  if (!open || index >= queue.length) return null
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

  // INLINE CALL BUTTON (owner request): «زرار اتصال على الشمال نفس الحتة —
  // فيتصل على رقم ولي الأمر، من غير خانة لوحدها». It dials the SAME resolved
  // number this item would message (reports default to the guardian per the
  // recipient picker), via the native tel: protocol — no popup blocker, no
  // queue state touched: the item stays put and the teacher still decides
  // إرسال / تخطي afterwards.
  const telHref = formatWhatsAppPhone(item.phone)

  const advance = () => {
    if (isBatchBoundary) {
      const until = Date.now() + BATCH_PAUSE_MS
      setPauseUntil(until)
      setRemainingPause(BATCH_PAUSE_MS)
      pauseTimerRef.current = window.setTimeout(() => {
        pauseTimerRef.current = null
        setPauseUntil(0)
        setRemainingPause(0)
        onAdvance()
      }, BATCH_PAUSE_MS)
    } else {
      // Advance immediately after the link opens. Waiting on a timeout is
      // unreliable when mobile browsers background the dashboard tab.
      onAdvance()
    }
  }

  // The user tapped the real <a> link. The browser handles the WhatsApp
  // navigation natively — we only advance the queue.
  const handleSendTap = (event) => {
    if (!waHref) {
      event.preventDefault()
      setFailed(true)
      return
    }
    if (pauseUntil) {
      event.preventDefault()
      return
    }
    setFailed(false)
    advance()
  }

  const skip = () => {
    setFailed(false)
    onAdvance({ skipped: true })
  }

  const greenButtonClass = 'flex-1 flex items-center justify-center gap-1.5 bg-[#25D366] hover:bg-[#1ebe5b] text-[#06231a] border border-[#25D366] font-black py-2 rounded-lg text-sm transition select-none'

  // 44l: receipts for admin renewals pass name (no student object) — keep the
  // teacher wording for student items and a neutral one for everything else.
  const recipientName = item.student?.name || item.name || ''
  const recipientLabel = item.student ? 'الطالب' : 'المستلم'
  // Idempotency hint (migration 068): this student was already recorded as
  // sent (any device) within the last 24h — the teacher decides, but sees it.
  const recentlySent = Boolean(sentKeys?.has?.(item.key))
  return (
    <Modal open={open} onClose={onClose} title={`إرسال (${index + 1}/${queue.length})`} dismissible={false}>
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
      <p className="text-sm mb-2">
        <strong>{recipientLabel}:</strong> {recipientName}
        {item.contactKind && item.contactKind !== 'auto' && (
          <span className="nk-pill nk-pill-neutral !text-[.62rem] ms-2 align-middle">{contactKindLabel(item.contactKind)}</span>
        )}
      </p>
      {(sentCount > 0 || skippedCount > 0) && (
        <p className="text-[.68rem] mb-1 text-fg-subtle">
          تم إرسال <b>{sentCount}</b>{skippedCount > 0 && (<> · تم تخطي <b>{skippedCount}</b></>)} · المتبقي <b>{remainingCount}</b>
        </p>
      )}
      <p className="text-[11px] mb-2 text-fg-subtle">{item.student ? 'كل ضغطة تفتح واتساب برسالة الطالب مباشرة — اضغط الزرّ الأخضر.' : 'كل ضغطة تفتح واتساب برسالة العضو مباشرة — اضغط الزرّ الأخضر.'}</p>
      {isBatchBoundary && <p className="text-[11px] mb-2 text-amber-300">بعد كل 100 رسالة سيأخذ الإرسال وقفة قصيرة لحماية WhatsApp والمتصفح.</p>}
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
        <div className="glass-input p-3 rounded text-xs whitespace-pre-line text-fg-subtle max-h-48 overflow-y-auto mb-4">{currentMessage}</div>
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
      <div className="flex gap-2">
        {waHref ? (
          <a
            href={waHref}
            target="_blank"
            rel="noopener noreferrer"
            onClick={handleSendTap}
            className={greenButtonClass}
          >
                        {failed ? 'إعادة المحاولة' : 'إرسال WhatsApp'}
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
        <button type="button" onClick={skip} disabled={!!pauseUntil} className="flex-1 glass-input hover:bg-white/10 text-fg-subtle font-bold py-2 rounded-lg text-sm disabled:opacity-50">تخطي</button>
        <button type="button" onClick={onClose} className="flex-1 bg-rose-500/10 text-rose-400 border border-rose-500/30 font-bold py-2 rounded-lg text-sm">إيقاف</button>
      </div>
      <p className="text-[10px] mb-0 mt-2 text-fg-muted">زرار «اتصال» بيفتح تطبيق الهاتف على نفس الرقم ده — من غير ما يمسّح أو يحرك القائمة؛ بعدها تختار إرسال أو تخطي عادي.</p>
    </Modal>
  )
}
