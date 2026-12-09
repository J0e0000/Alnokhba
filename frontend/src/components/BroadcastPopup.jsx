import { useEffect, useState } from 'react'
import Icon from './icons'

// ═══════════════════════════════════════════════════════════════════════════
// BROADCAST POPUP (owner live-review item 13) — when a message sent by the
// admin reaches the teacher, it pops up the next time they open the app.
// HARD RULES from the owner:
//   • it must NOT block the screen — no backdrop, no modal, page stays
//     fully interactive; the card only occupies its own corner;
//   • it dismisses — the ✕ (or the auto-hide timer) closes it, and the
//     dismissal is remembered through the same dismissedBroadcasts flow the
//     bell uses, so the same message never pops twice.
// The newest not-yet-dismissed broadcast wins (one at a time). Expired
// broadcasts never reach this component — the store already filters them.
// ═══════════════════════════════════════════════════════════════════════════

const AUTO_HIDE_MS = 15000

export default function BroadcastPopup({ broadcasts, dismissedBroadcasts, onDismiss }) {
  const [visible, setVisible] = useState(true)
  const broadcast = (broadcasts || []).find((b) => b && !dismissedBroadcasts.includes(b.id))
  const show = Boolean(broadcast) && visible

  // Reset the auto-hide when a DIFFERENT message arrives.
  useEffect(() => {
    setVisible(true)
  }, [broadcast?.id])

  useEffect(() => {
    if (!show) return undefined
    const t = window.setTimeout(() => setVisible(false), AUTO_HIDE_MS)
    return () => window.clearTimeout(t)
  }, [show, broadcast?.id])

  if (!show) return null

  return (
    <div
      className="fixed z-[55] inset-x-3 bottom-24 sm:inset-x-auto sm:bottom-4"
      style={{ insetInlineEnd: '1rem', maxWidth: 'min(22rem, calc(100vw - 1.5rem))' }}
      role="status"
      aria-live="polite"
    >
      <div
        className="rounded-2xl border border-subtle shadow-lg p-3.5"
        style={{ background: 'var(--surface-solid)' }}
      >
        <div className="flex items-start gap-2.5">
          <span
            className="shrink-0 w-8 h-8 rounded-xl grid place-items-center"
            style={{ background: 'rgba(201,151,28,.14)', color: 'var(--brand-gold)' }}
            aria-hidden="true"
          >
            <Icon name="megaphone" size={16} />
          </span>
          <div className="flex-1 min-w-0">
            <b className="block text-[.74rem] text-fg">رسالة من إدارة النخبة</b>
            <p className="m-0 mt-1 text-[.76rem] leading-6 text-fg break-words">{broadcast.message}</p>
            <small className="block mt-1 text-[.64rem] text-fg-subtle">
              {new Date(broadcast.created_at).toLocaleString('ar-EG', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' })}
            </small>
          </div>
          <button
            className="shrink-0 text-fg-subtle hover:text-fg leading-none p-1"
            onClick={() => { setVisible(false); onDismiss?.(broadcast.id) }}
            aria-label="إخفاء الرسالة"
            title="إخفاء — مش هتظهر تاني"
          >
            <Icon name="x" size={15} />
          </button>
        </div>
      </div>
    </div>
  )
}
