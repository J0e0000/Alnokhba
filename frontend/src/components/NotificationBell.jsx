import { useEffect, useRef, useState } from 'react'
import Icon from './icons'
import { animate, prefersReducedMotion } from '../lib/animeMotion'

export default function NotificationBell({ broadcasts, dismissedBroadcasts, onDismiss, updatesUnread = 0 }) {
  const [open, setOpen] = useState(false)
  const ref = useRef(null)
  const badgeRef = useRef(null)
  const unreadCount = broadcasts.filter((b) => !dismissedBroadcasts.includes(b.id)).length + updatesUnread
  useEffect(() => {
    if (!badgeRef.current || unreadCount === 0 || prefersReducedMotion()) return
    animate(badgeRef.current, { scale: [0.8, 1.18, 1], duration: 360, ease: 'out(4)' })
  }, [unreadCount])

  useEffect(() => {
    const onClickOutside = (e) => { if (ref.current && !ref.current.contains(e.target)) setOpen(false) }
    document.addEventListener('mousedown', onClickOutside)
    return () => document.removeEventListener('mousedown', onClickOutside)
  }, [])

  return (
    <div className="relative" ref={ref}>
      <button onClick={() => setOpen((o) => !o)} title="الإشعارات" className="relative text-fg-subtle hover:text-fg text-lg">
        <Icon name="bell" size={18} />
        {unreadCount > 0 && (
          <span ref={badgeRef} className="absolute -top-1.5 -left-1.5 bg-rose-500 text-white text-[9px] font-bold w-4 h-4 rounded-full flex items-center justify-center">
            {unreadCount > 9 ? '9+' : unreadCount}
          </span>
        )}
      </button>

      {open && (
        <div
          className="absolute mt-2 rounded-xl shadow-lg z-50 border border-subtle"
          style={{
            insetInlineEnd: 0,
            width: 'min(18rem, calc(100vw - 1.5rem))',
            /* SOLID surface (owner live-review item 3): the popover used the
               translucent --surface glass with backdrop-filter removed, so
               the page underneath bled straight through it and read like a
               clipped first line. Opaque card + the list scrolling UNDER the
               pinned header keeps every line readable. */
            background: 'var(--surface-solid)',
          }}
        >
          <div className="px-3 py-2 border-b border-subtle text-xs font-bold text-fg">الإشعارات</div>
          <div className="max-h-72 overflow-y-auto pb-1">
            {updatesUnread > 0 && (
              <p className="px-3 pt-2 mb-0 text-[10px] text-brand-gold-hover font-bold"><Icon name="sparkles" size={12} style={{ marginInlineEnd: 4, verticalAlign: '-0.2em' }} />{updatesUnread} تحديث من النخبة بانتظارك — افتح مركز الإشعارات</p>
            )}
            {broadcasts.length === 0 ? (
              <p className="text-fg-subtle text-xs text-center py-6">مفيش إشعارات لسه</p>
            ) : (
              <div className="divide-y divide-[var(--surface-border)]">
                {broadcasts.map((b) => {
                  const isUnread = !dismissedBroadcasts.includes(b.id)
                  return (
                    <button key={b.id} onClick={() => onDismiss(b.id)}
                      className={`w-full text-right px-3 py-2.5 text-xs hover:bg-black/5 ${isUnread ? 'text-fg' : 'text-fg-subtle'}`}>
                      <div className="flex items-start gap-2">
                        {isUnread && <span className="w-1.5 h-1.5 rounded-full bg-brand-gold mt-1 shrink-0" />}
                        <div className="min-w-0">
                          <p className="m-0 leading-6 break-words">{b.message}</p>
                          <p className="text-[10px] text-fg-subtle mt-1">{new Date(b.created_at).toLocaleDateString('ar-EG')}</p>
                        </div>
                      </div>
                    </button>
                  )
                })}
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  )
}
