#!/usr/bin/env python3
"""Part 3A surgery — ONE notification surface.
TeacherNotificationCenter drops its own bell button, the expand/collapse
wrapper, the invisible full-screen click-catcher and the dual mobile/desktop
panel skins. It becomes the single panel CONTENT: one list, newest first,
display-de-duplicated (identical title+body collapse into one row with a
count), opaque background, unread reported upward so exactly one badge
exists (on the shell bell), cleared only by an explicit action."""
import re

P = "/home/z/my-project/frontend/src/components/TeacherNotificationCenter.jsx"
s = open(P, encoding="utf-8").read()

# 1. signature: new props (broadcasts merged in, unread reported up)
s = s.replace(
    "export default function TeacherNotificationCenter({ onSelectStudent, onOpenInsights, onOpenUpdatePopup }) {",
    "export default function TeacherNotificationCenter({ onSelectStudent, onOpenInsights, onOpenUpdatePopup, broadcasts = [], dismissedBroadcasts = [], onDismissBroadcast, onUnreadChange }) {",
)

# 2. report the true unread upward whenever it changes (one badge lives on the shell bell)
s = s.replace(
    "  const totalUnread = unreadCount",
    """  const totalUnread = unreadCount

  // PART 3 (handover): exactly ONE badge exists — on the shell bell. This
  // panel is the single source of truth for the unread count and reports it
  // upward; it never clears the count by merely being open.
  useEffect(() => { onUnreadChange?.(totalUnread) }, [totalUnread, onUnreadChange])""",
)

# 3. display-level de-dup: identical title+body collapse into one row (count shown)
s = s.replace(
    """  const filteredEvents = categoryFilter === 'all'
    ? events
    : events.filter((e) => categoryOfEvent(e) === categoryFilter)""",
    """  const filteredEvents = categoryFilter === 'all'
    ? events
    : events.filter((e) => categoryOfEvent(e) === categoryFilter)

  // PART 3: repeated alerts (the portal→teacher bridge inserts one row per
  // student notification) collapse into ONE row — the newest — with a ×N
  // count. Read-state sweeps already handle the whole group.
  const dedupedEvents = useMemo(() => {
    const seen = new Map()
    for (const e of filteredEvents) {
      const key = `${e.title || ''}|${e.body || ''}`
      const cur = seen.get(key)
      if (!cur) seen.set(key, { ...e, dupCount: 1 })
      else {
        cur.dupCount += 1
        // the group counts as unread if ANY copy is unread
        if (!e.is_read) cur.is_read = false
      }
    }
    return [...seen.values()]
  }, [filteredEvents])""",
)

# 4. replace the whole render tail (bell + expanded wrapper + dual panels)
tail_anchor = "  return (\n    <div className=\"relative\">\n      <button"
idx = s.index(tail_anchor)
new_render = """  // The panel CONTENT — mounted by the shell bell (desktop popover / phone
  // sheet). No bell of its own, no wrapper, no click-catcher: everything in
  // here is tappable and the background never dims or blocks.
  return (
    <div
      className="nk-notif-content"
      style={{ display: 'flex', flexDirection: 'column', maxHeight: 'inherit', background: 'var(--surface-solid, #fff)', borderRadius: 'inherit' }}
      dir={isArabic ? 'rtl' : 'ltr'}
    >
            <div className="flex flex-wrap items-center justify-between gap-2 px-4 py-3 border-b border-subtle">
              <h3 className="text-sm font-bold text-fg"><Icon name="bell" size={16} style={{ verticalAlign: '-0.25em', marginInlineEnd: 6 }} /> {isArabic ? 'التنبيهات' : 'Notifications'}</h3>
              <div className="flex flex-wrap items-center gap-2">
                {onOpenUpdatePopup && (
                  <button onClick={onOpenUpdatePopup} className="text-brand-gold-hover text-xs font-bold" title={isArabic ? 'شرح تحديث الكروت — يظهر تلقائيًا مرة واحدة' : 'The cards update tutorial — shows once automatically'}>
                    <Icon name="sparkles" size={16} style={{ verticalAlign: '-0.3em', marginInlineEnd: 6 }} /> {isArabic ? 'شو الجديد' : "What's new"}
                  </button>
                )}
                {pushPermission !== 'unsupported' && !pushReady && <button onClick={enableBrowserNotifications} className="action-button !min-h-10 min-w-0 rounded-xl border border-brand-gold/30 px-3 py-1.5 text-xs font-bold text-brand-gold-hover"><Icon name="bell" size={15} style={{ marginInlineEnd: 6, verticalAlign: '-0.2em' }} />{isArabic ? 'تفعيل إشعارات المتصفح' : 'Enable browser alerts'}</button>}
                <button onClick={() => setShowAll((v) => !v)} className="text-brand-gold-hover text-xs font-bold" title={isArabic ? 'الرسايل الواصلة بعد ما فتحت الموقع بس هي اللي بتظهر افتراضيًا' : 'Only messages that arrived after you opened the site show by default'}>
                  {showAll ? (isArabic ? 'الجديدة فقط' : 'New only') : (isArabic ? 'عرض الكل' : 'Show all')}
                </button>
                {totalUnread > 0 && <button onClick={markAllRead} className="text-brand-gold-hover text-xs font-bold">{isArabic ? 'قراءة الكل' : 'Read all'}</button>}
              </div>
            </div>
            <div className="flex gap-1 px-4 pt-3 overflow-x-auto">
              {[
                ['all', isArabic ? 'الكل' : 'All'],
                ['reports', isArabic ? 'تقارير' : 'Reports'],
                ['payment', isArabic ? 'مدفوعات' : 'Payment'],
                ['attendance', isArabic ? 'حضور' : 'Attendance'],
                ['performance', isArabic ? 'أداء' : 'Performance'],
                ['general', isArabic ? 'عام' : 'General'],
              ].map(([key, label]) => (
                <button key={key} onClick={() => setCategoryFilter(key)}
                  className={`text-[11px] px-2.5 py-1 rounded-full border whitespace-nowrap transition-colors ${categoryFilter === key ? 'bg-brand-gold/15 text-brand-gold-hover border-brand-gold/40 font-bold' : 'text-fg-subtle border-subtle hover:text-fg'}`}>
                  {label}
                </button>
              ))}
            </div>
            <div className="px-4 pt-1.5 pb-1 flex items-center justify-between gap-2">
              <span className="text-fg-muted text-[10px]">{dedupedEvents.length + visibleBroadcasts.length} {isArabic ? 'تنبيه' : 'notifications'}</span>
              {!showAll && hiddenUnread > 0 ? (
                <button onClick={() => setShowAll(true)} className="text-brand-gold-hover text-[10px] font-bold">
                  {isArabic ? `فيه ${Math.min(hiddenUnread, 99)}${hiddenUnread > 99 ? '+' : ''} رسالة أقدم غير مقروءة — اعرضها` : `${Math.min(hiddenUnread, 99)}${hiddenUnread > 99 ? '+' : ''} older unread — show them`}
                </button>
              ) : (
                <span className="text-fg-subtle text-[10px]">{isArabic ? 'اسحب التنبيه جانبًا لإزالته ⇄' : 'Swipe a notification away to remove ⇄'}</span>
              )}
            </div>
            {!showAll && since && (
              <p className="px-4 pb-1 text-fg-muted text-[10px] mt-0 mb-0">
                {isArabic ? 'القايمة بتوريك اللي وصل بعد ما فتحت الموقع في الجلسة دي — «عرض الكل» للتاريخ كله.' : 'Showing what arrived after you opened the site this session — "Show all" for the full history.'}
              </p>
            )}
            <div className="overflow-y-auto flex-1">
              {/* Admin announcements (رسالة من إدارة النخبة) live in the SAME
                  list, newest first — the in-page card is hidden ONLY by its
                  own «إخفاء الرسالة» button, never by opening this panel. */}
              {visibleBroadcasts.map((b) => (
                <div key={b.id} className="w-full text-right px-4 py-3 border-b border-subtle bg-brand-gold/5">
                  <div className="flex items-start gap-2">
                    <span className="mt-0.5"><Icon name="megaphone" size={16} /></span>
                    <div className="flex-1 min-w-0">
                      <p className="text-sm text-fg font-bold">{b.title || (isArabic ? 'رسالة من إدارة النخبة' : 'Message from admin')}</p>
                      {b.body && <p className="text-fg-subtle text-xs mt-0.5">{b.body}</p>}
                      <p className="text-fg-muted text-[10px] mt-1">{b.created_at ? new Date(b.created_at).toLocaleString(isArabic ? 'ar-EG' : 'en', { hour: '2-digit', minute: '2-digit', day: 'numeric', month: 'short' }) : ''}</p>
                    </div>
                    {onDismissBroadcast && (
                      <button
                        onClick={() => onDismissBroadcast(b.id)}
                        className="text-fg-subtle hover:text-fg text-xs font-bold shrink-0"
                        aria-label={isArabic ? 'إخفاء الرسالة' : 'Dismiss'}
                      >
                        ✕
                      </button>
                    )}
                  </div>
                </div>
              ))}
              {dedupedEvents.length === 0 && visibleBroadcasts.length === 0 ? (
                <div className="text-center py-8 px-4">
                  <p className="text-fg-muted text-sm mt-0 mb-0">{isArabic ? (showAll ? 'لا توجد تنبيهات' : 'مفيش رسايل جديدة لسه') : (showAll ? 'No notifications' : 'No new messages yet')}</p>
                  {!showAll && <p className="text-fg-muted text-xs mt-1 mb-0">{isArabic ? 'اللي بيوصل بعد ما تفتح الموقع بيظهر هنا على طول — والتاريخ كله في «عرض الكل».' : 'Messages arriving after you open the site appear here — full history lives in "Show all".'}</p>}
                </div>
              ) : (
                dedupedEvents.map((event) => (
                  <SwipeRow key={event.id} onRemove={() => removeEvent(event)}>
                  <button
                    onClick={() => {
                      if (!event.is_read) markRead(event)
                      // فريق التحليل report events (InsightsNotifier): jump to the
                      // insights TAB inside Settings — never a popup over it.
                      if ((event.title || '').startsWith('فريق التحليل') && onOpenInsights) {
                        onOpenInsights()
                        return
                      }
                      if (event.related_student_id && onSelectStudent) {
                        onSelectStudent(event.related_student_id, event.event_type)
                      }
                    }}
                    className={`w-full text-right px-4 py-3 border-b border-subtle hover:bg-white/5 transition-colors ${!event.is_read ? 'bg-brand-gold/5' : ''}`}
                  >
                    <div className="flex items-start gap-2">
                      <span className="mt-0.5"><Icon name={eventIconOf(event)} size={16} /></span>
                      <div className="flex-1 min-w-0">
                        <p className={`text-sm ${!event.is_read ? 'text-fg font-bold' : 'text-fg-subtle'}`}>
                          {event.title}
                          {event.dupCount > 1 && <span className="text-fg-muted text-[10px] font-bold"> ×{event.dupCount}</span>}
                        </p>
                        {event.body && <p className="text-fg-subtle text-xs mt-0.5 truncate">{event.body}</p>}
                        <p className="text-fg-muted text-[10px] mt-1">
                          {new Date(event.created_at).toLocaleString(isArabic ? 'ar-EG' : 'en', { hour: '2-digit', minute: '2-digit', day: 'numeric', month: 'short' })}
                        </p>
                      </div>
                      {!event.is_read && <span className="w-2 h-2 rounded-full bg-brand-gold shrink-0 mt-1.5" />}
                    </div>
                  </button>
                  </SwipeRow>
                ))
              )}
            </div>
    </div>
  )
}
"""
s = s[:idx] + new_render

# 5. useMemo import + visibleBroadcasts
s = s.replace("import { useState, useEffect, useCallback, useRef } from 'react'",
              "import { useState, useEffect, useCallback, useRef, useMemo } from 'react'")
s = s.replace("  const totalUnread = unreadCount",
              """  const visibleBroadcasts = (broadcasts || []).filter((b) => b && !dismissedBroadcasts.includes(b.id))

  const totalUnread = unreadCount""", 1)

open(P, "w", encoding="utf-8").write(s)
print("TeacherNotificationCenter rewritten — chars:", len(s))
