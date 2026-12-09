import { useEffect, useRef, useState, useCallback } from 'react'
import Icon from './icons'
import TeacherNotificationCenter from './TeacherNotificationCenter'

/**
 * THE single notification surface (Part 3A of the handover).
 * One bell — admin announcements and system alerts in the same list inside
 * TeacherNotificationCenter. Desktop (≥640px): an opaque popover anchored
 * under the bell. Phone: one opaque bottom sheet that sits ABOVE the bottom
 * nav — nothing clipped, internal scroll. Closes on outside click, Escape,
 * tapping the bell again, and the sheet's ✕. The badge shows the panel's
 * true unread count (single source of truth), capped at 99+, and is cleared
 * only by an explicit action (row tap / قراءة الكل) — never by merely
 * opening the panel.
 */
export default function NotificationBell({ broadcasts, dismissedBroadcasts, onDismiss, onSelectStudent, onOpenInsights, onOpenUpdatePopup }) {
  const [open, setOpen] = useState(false)
  const [isDesktop, setIsDesktop] = useState(() => typeof window !== 'undefined' && window.matchMedia('(min-width: 640px)').matches)
  const [panelUnread, setPanelUnread] = useState(0)
  const ref = useRef(null)

  useEffect(() => {
    const mq = window.matchMedia('(min-width: 640px)')
    const onChange = (e) => setIsDesktop(e.matches)
    mq.addEventListener('change', onChange)
    return () => mq.removeEventListener('change', onChange)
  }, [])

  useEffect(() => {
    if (!open) return undefined
    const onClickOutside = (e) => { if (ref.current && !ref.current.contains(e.target)) setOpen(false) }
    const onKey = (e) => { if (e.key === 'Escape') setOpen(false) }
    document.addEventListener('mousedown', onClickOutside)
    document.addEventListener('keydown', onKey)
    return () => {
      document.removeEventListener('mousedown', onClickOutside)
      document.removeEventListener('keydown', onKey)
    }
  }, [open])

  const onUnreadChange = useCallback((n) => setPanelUnread(Number(n) || 0), [])

  const unread = panelUnread

  const panel = open ? (
    <TeacherNotificationCenter
      embedded
      onSelectStudent={onSelectStudent}
      onOpenInsights={onOpenInsights}
      onOpenUpdatePopup={onOpenUpdatePopup}
      broadcasts={broadcasts}
      dismissedBroadcasts={dismissedBroadcasts}
      onDismissBroadcast={onDismiss}
      onUnreadChange={onUnreadChange}
    />
  ) : null

  return (
    <div className="relative" ref={ref}>
      <button
        onClick={() => setOpen((o) => !o)}
        title="الإشعارات"
        aria-label={`الإشعارات${unread > 0 ? ` — ${unread} غير مقروء` : ''}`}
        aria-expanded={open}
        className="relative w-9 h-9 grid place-items-center rounded-xl border border-subtle text-fg-subtle hover:text-fg bg-transparent"
        style={{ minWidth: 36, minHeight: 36 }}
      >
        <Icon name="bell" size={18} />
        {unread > 0 && (
          <span
            className="absolute -top-1.5 -left-1.5 bg-rose-500 text-white text-[9px] font-bold min-w-4 h-4 px-1 rounded-full flex items-center justify-center"
            aria-hidden="true"
          >
            {unread > 99 ? '99+' : unread}
          </span>
        )}
      </button>

      {open && isDesktop && (
        <div
          className="absolute mt-2 rounded-xl shadow-lg z-30 overflow-hidden"
          style={{
            insetInlineEnd: 0,
            width: 'min(24rem, calc(100vw - 1.5rem))',
            maxHeight: 'min(70vh, 560px)',
            background: 'var(--surface-solid, #fff)',
            border: '1px solid var(--surface-border, #E9DFC9)',
          }}
          role="dialog"
          aria-label="الإشعارات"
        >
          <div style={{ maxHeight: 'min(70vh, 560px)', overflowY: 'auto', display: 'flex', flexDirection: 'column' }}>
            {panel}
          </div>
        </div>
      )}

      {open && !isDesktop && (
        <div
          className="fixed inset-0 z-[56]"
          style={{ background: 'rgba(14,33,72,.38)', display: 'flex', alignItems: 'flex-end', justifyContent: 'center' }}
          onClick={() => setOpen(false)}
        >
          <div
            className="w-full"
            style={{
              maxWidth: 430,
              background: 'var(--surface-solid, #fff)',
              borderRadius: '18px 18px 0 0',
              maxHeight: '82vh',
              paddingBottom: 'calc(12px + env(safe-area-inset-bottom))',
            }}
            role="dialog"
            aria-modal="true"
            aria-label="الإشعارات"
            onClick={(e) => e.stopPropagation()}
          >
            <div style={{ width: 36, height: 4, borderRadius: 2, background: 'var(--surface-border, #E9DFC9)', margin: '8px auto 4px' }} />
            <div style={{ display: 'flex', alignItems: 'center', gap: 10, padding: '0 14px 4px' }}>
              <span style={{ flex: 1 }} />
              <button
                className="w-[30px] h-[30px] grid place-items-center rounded-lg border border-subtle text-fg-muted"
                onClick={() => setOpen(false)}
                aria-label="إغلاق"
              >
                <Icon name="x" size={14} />
              </button>
            </div>
            <div style={{ maxHeight: 'calc(82vh - 60px)', overflowY: 'auto', display: 'flex', flexDirection: 'column' }}>
              {panel}
            </div>
          </div>
        </div>
      )}
    </div>
  )
}
