/**
 * TeacherNotificationCenter — مركز تنبيهات المدرّس
 * 
 * Shows events like: student submission, exam completion, payment recorded,
 * assistant request, student insight triggers.
 * 
 * Reuses the existing NotificationBell pattern but extends it with
 * teacher-specific events from teacher_notification_events table.
 */
import { useState, useEffect, useCallback, useRef, useMemo } from 'react'
import Icon from './icons'
import { useToast } from '../context/ToastContext'
import { supabase } from '../lib/supabaseClient'
import { useAuth } from '../context/AuthContext'
import { useLanguage } from '../context/LanguageContext'
import { registerTeacherPush, hasTeacherPushSubscription } from '../lib/pushNotifications'
import { POPUP_MARKER, UPDATE_MARKER } from '../lib/platformUpdates'

// Swipeable notification row (teacher request): drag a notification sideways
// (either direction, ~80px threshold) to remove it from the list. The inner
// button keeps its normal tap behavior — only horizontal intent swipes.
function SwipeRow({ onRemove, children }) {
  const [dx, setDx] = useState(0)
  const [dragging, setDragging] = useState(false)
  const [gone, setGone] = useState(false)
  const start = useRef(null)

  const onTouchStart = (e) => {
    const t = e.touches[0]
    start.current = { x: t.clientX, y: t.clientY }
    setDragging(true)
  }
  const onTouchMove = (e) => {
    if (!start.current) return
    const t = e.touches[0]
    const dxNow = t.clientX - start.current.x
    const dyNow = t.clientY - start.current.y
    // Horizontal intent only — vertical drags keep scrolling the list.
    if (Math.abs(dxNow) > Math.abs(dyNow)) setDx(Math.max(-140, Math.min(140, dxNow)))
  }
  const onTouchEnd = () => {
    setDragging(false)
    start.current = null
    if (Math.abs(dx) > 80) {
      setGone(true)
      setTimeout(onRemove, 180)
    } else {
      setDx(0)
    }
  }

  return (
    <div
      onTouchStart={onTouchStart}
      onTouchMove={onTouchMove}
      onTouchEnd={onTouchEnd}
      style={{
        transform: gone ? `translateX(${dx >= 0 ? '' : '-'}110%)` : `translateX(${dx}px)`,
        opacity: gone ? 0 : Math.max(0.35, 1 - Math.abs(dx) / 180),
        transition: dragging ? 'none' : 'transform .18s ease, opacity .18s ease',
        overflow: 'hidden',
      }}
    >
      {children}
    </div>
  )
}

export default function TeacherNotificationCenter({ onSelectStudent, onOpenInsights, onOpenUpdatePopup, broadcasts = [], dismissedBroadcasts = [], onDismissBroadcast, onUnreadChange }) {
  const { effectiveTeacherId, profile } = useAuth()
  const { isArabic } = useLanguage()
  const { showToast } = useToast()
  const [events, setEvents] = useState([])
  const [unreadCount, setUnreadCount] = useState(0)
  // The old pinned updates section is RETIRED (note #23): the popup in
  // AppShell owns "what's new" now, and this stream only shows real events.
  // Opens DIRECTLY to the list (review round 2, note d) — the component only
  // ever mounts inside the AppShell modal, so a collapsed state there was
  // just a lone bell button with no content.
  const [expanded, setExpanded] = useState(true)
  const [categoryFilter, setCategoryFilter] = useState('all')
  const [pushPermission, setPushPermission] = useState(() => typeof Notification !== 'undefined' ? Notification.permission : 'unsupported')
  const [pushReady, setPushReady] = useState(false)
  // ── Task 44i: «ميظهرليش غير الرسايل اللي اتبعتت بعد ما سجلت مش قبل» ──
  // since = لحظة فتح الموقع في هذا التاب (sessionStorage يكمّل عبر الـ reload،
  // وتاب جديد = جلسة جديدة). الرسايل الأقدم تختفي من القايمة الافتراضية
  // وتظهر بزر «عرض الكل». وكمان حد تسجيل العضوية: أعضاء الورك سبيس
  // مش المفروض يشوفوا تاريخ صاحب الحساب اللي قبل تسجيلهم.
  const [since] = useState(() => {
    try {
      const k = 'alnokhba_notif_since'
      let v = sessionStorage.getItem(k)
      if (!v) { v = new Date().toISOString(); sessionStorage.setItem(k, v) }
      return v
    } catch { return null }
  })
  const [showAll, setShowAll] = useState(false)
  const [hiddenUnread, setHiddenUnread] = useState(0)

  const loadEvents = useCallback(async () => {
    if (!effectiveTeacherId) return
    try {
      let qy = supabase
        .from('teacher_notification_events')
        .select('*')
        .eq('teacher_id', effectiveTeacherId)
      // حد تسجيل العضوية — أعضاء الورك سبيس لا يرون تاريخ ما قبل تسجيلهم
      if (profile?.created_at) qy = qy.gte('created_at', profile.created_at)
      // حد الجلسة: افتراضيًا الرسايل الواصلة بعد فتح الموقع فقط
      if (!showAll && since) qy = qy.gte('created_at', since)
      const { data } = await qy.order('created_at', { ascending: false }).limit(30)
      ////system bookkeeping rows (retired updates, card pool, popup
      // state) never render in the regular stream.
      const stream = (data || []).filter((e) => {
        const t = String(e.title || '')
        return !t.startsWith(UPDATE_MARKER) && !t.startsWith('🎴') && !t.startsWith(POPUP_MARKER)
      })
      setEvents(stream)
      setUnreadCount(stream.filter((e) => !e.is_read).length)
      // عدّاد القديم غير المقروء — يظهر كسطر إرشادي فوق القايمة.
      // FIX (badge/tab/list agreement): the middle filter used to be
      // `.not('title', 'like', '%')` — a pattern that matches EVERY title, so
      // the NOT-LIKE dropped ALL rows and hiddenUnread was always 0 while the
      // full-history list still held unread items («عرض الكل» disagreed with
      // the badge). It now excludes exactly the three bookkeeping markers the
      // stream filter excludes above.
      if (!showAll && since) {
        let cq = supabase
          .from('teacher_notification_events')
          .select('id', { count: 'exact', head: true })
          .eq('teacher_id', effectiveTeacherId)
          .eq('is_read', false)
          .not('title', 'like', `${UPDATE_MARKER}%`)
          .not('title', 'like', '🎴%')
          .not('title', 'like', `${POPUP_MARKER}%`)
        if (profile?.created_at) cq = cq.gte('created_at', profile.created_at)
        cq = cq.lt('created_at', since)
        const { count } = await cq
        setHiddenUnread(count || 0)
      } else {
        setHiddenUnread(0)
      }
    } catch {
      // table may not exist yet — silently ignore
    }
  }, [effectiveTeacherId, profile?.created_at, since, showAll])

  useEffect(() => { loadEvents() }, [loadEvents])

  useEffect(() => {
    let active = true
    hasTeacherPushSubscription(effectiveTeacherId).then((ready) => { if (active) setPushReady(ready) }).catch(() => { if (active) setPushReady(false) })
    return () => { active = false }
  }, [effectiveTeacherId])

  const notifyIncoming = (event) => {
    try {
      const AudioCtx = window.AudioContext || window.webkitAudioContext
      if (AudioCtx) { const ctx = new AudioCtx(); const osc = ctx.createOscillator(); const gain = ctx.createGain(); osc.frequency.value = 880; gain.gain.value = 0.045; osc.connect(gain); gain.connect(ctx.destination); osc.start(); osc.stop(ctx.currentTime + 0.16) }
    } catch {}
    if (typeof Notification !== 'undefined' && Notification.permission === 'granted') new Notification(event.title || 'تنبيه جديد', { body: event.body || '', icon: '/nokhba-mark.svg' })
    showToast(`${event.title || (isArabic ? 'تنبيه جديد' : 'New notification')}`, 'info', 4500)
  }

  const enableBrowserNotifications = async () => {
    try {
      const result = await registerTeacherPush(effectiveTeacherId)
      if (!result.ok) { const message = result.reason === 'missing_vapid_key' ? (isArabic ? 'أضف VITE_VAPID_PUBLIC_KEY في إعدادات النشر أولاً' : 'Add VITE_VAPID_PUBLIC_KEY to deployment settings first') : result.reason === 'invalid_vapid_key' ? (isArabic ? 'مفتاح VAPID العام غير صحيح أو لا يطابق المفتاح الموجود في Supabase' : 'The VAPID public key is invalid or does not match Supabase') : result.reason === 'insecure_context' ? (isArabic ? 'الإشعارات الخارجية تحتاج HTTPS. استخدم رابط Vercel أو localhost الآمن أثناء الاختبار.' : 'External notifications require HTTPS. Use the deployed HTTPS URL or a secure local context.') : (isArabic ? 'تعذر تفعيل الإشعارات' : 'Could not enable notifications'); showToast(message, 'error'); return }
      setPushPermission('granted')
      setPushReady(true)
      showToast(isArabic ? 'تم تفعيل الإشعارات على هذا الجهاز' : 'Notifications enabled on this device', 'success')
    } catch (err) { console.error('Push registration failed:', err); showToast(isArabic ? 'تعذر حفظ اشتراك الإشعارات' : 'Could not save push subscription', 'error') }
  }

  // Realtime subscription for new events
  useEffect(() => {
    if (!effectiveTeacherId) return
    const channelName = `teacher-notif-${effectiveTeacherId}`
    let channel
    try {
      channel = supabase
        .channel(channelName)
        .on('postgres_changes', {
          event: 'INSERT',
          schema: 'public',
          table: 'teacher_notification_events',
          filter: `teacher_id=eq.${effectiveTeacherId}`,
        }, (payload) => {
          ///system bookkeeping rows (updates + card pool) never toast —
          // updates refresh the pinned section, pool rows are invisible.
          const t = String(payload.new?.title || '')
          ////system bookkeeping rows never toast or surface — the
          // old updates are retired, pool rows are invisible, popup state too.
          if (t.startsWith(UPDATE_MARKER) || t.startsWith('🎴') || t.startsWith(POPUP_MARKER)) return
          setEvents((prev) => [payload.new, ...prev].slice(0, 30))
          setUnreadCount((prev) => prev + 1)
          notifyIncoming(payload.new)
        })
        .subscribe()
    } catch {
      // realtime not available — silently ignore
    }
    return () => { if (channel) supabase.removeChannel(channel) }
  }, [effectiveTeacherId, isArabic, showToast])

  // FIX (read state kept resetting on reload): two root causes —
  //   1) the update result was never checked: an RLS/permission/network failure
  //      flipped the row locally, then the reload refetch brought it back unread;
  //   2) the portal→teacher bridge (migration 031) inserts a NEW event row for
  //      every student notification, so identical copies kept arriving — reading
  //      one left its duplicates unread ("same notification keeps showing").
  // Now: update is verified (error → toast, local state untouched), and ALL
  // unread copies with the same title+body are read together with the row.
  // ── Task 44i: «لما أدوس عليها خلاص تبقى read» — تحديد مقروء محصّن ──
  // التحديث المباشر كان بيفشل بصمت لما can_access_workspace() يرفض الحساب
  // (اشتراك مش active): الـ RLS بيرجّع 0 rows من غير error، وحالة القراءة
  // بترجع زي ما هي بعد أي reload (0/10908 صف مقروء في الإنتاج!). الحل:
  // RPC محصّن (migration 059) بيتحقق من العضوية مباشرة + عدّاد صفوف
  // بيرفض النجاح الفاضي + fallback للتحديث المباشر لقواعد أقدم.
  const markRead = async (eventOrId) => {
    const id = typeof eventOrId === 'string' ? eventOrId : eventOrId?.id
    if (!id) return
    const event = typeof eventOrId === 'string'
      ? (events.find((e) => e.id === id) || { id, title: '', body: '' })
      : eventOrId

    let ok = false
    try {
      const { data, error } = await supabase.rpc('mark_teacher_events_read', {
        p_event_id: id,
        p_title: null,
        p_body: null,
      })
      if (error) console.warn('rpc mark-read failed:', error.message)
      else if (typeof data === 'number') ok = data > 0 || event.is_read === true
    } catch (err) { console.warn('rpc mark-read threw:', err) }

    if (!ok) {
      const { error, count } = await supabase
        .from('teacher_notification_events')
        .update({ is_read: true })
        .eq('id', id)
        .eq('is_read', false)
        .select('id', { count: 'exact' })
      if (error) {
        console.warn('mark-read failed:', error.message)
        showToast(isArabic ? 'تعذر حفظ حالة القراءة — حاول تاني.' : 'Could not save the read state — try again.', 'error')
        return
      }
      ok = (count || 0) > 0 || event.is_read === true
    }

    // ALWAYS sweep identical unread copies (title+body): the portal→teacher
    // bridge inserts a row per student notification, so the same logical
    // notification often exists as several unread copies — reading one must
    // read them all or the rest keep re-appearing after reload.
    try {
      await supabase
        .from('teacher_notification_events')
        .update({ is_read: true })
        .eq('title', event.title || '')
        .eq('body', event.body || '')
        .eq('is_read', false)
    } catch { /* sweep is best-effort — non-fatal */ }

    const sameContent = (e) => e.title === event.title && (e.body || '') === (event.body || '')
    const next = events.map((e) => (e.id === id || sameContent(e) ? { ...e, is_read: true } : e))
    setEvents(next)
    // Recompute from the swept list so duplicates don't leave a ghost badge.
    setUnreadCount(next.filter((e) => !e.is_read).length)
  }

  // ضغطة على إشعار النظام نفسه (web push) → نعلّم التنبيه مقروء فورًا:
  // الـ SW بيبعت event_id بتاع التنبيه أول ما المستر يدوس على الإشعار.
  useEffect(() => {
    if (typeof navigator === 'undefined' || !navigator.serviceWorker) return
    const onMsg = (e) => {
      const d = e.data
      if (d && d.type === 'nokhba-mark-read' && d.eventId) markRead(d.eventId)
    }
    navigator.serviceWorker.addEventListener('message', onMsg)
    return () => navigator.serviceWorker.removeEventListener('message', onMsg)
  })

  const markAllRead = async () => {
    if (!effectiveTeacherId) return
    let error = null
    try {
      const rpc = await supabase.rpc('mark_teacher_events_read', { p_event_id: null, p_title: null, p_body: null })
      error = rpc.error || null
    } catch (err) { error = err }
    if (error) {
      // Fallback: direct update (older DB without the RPC)
      const res = await supabase
        .from('teacher_notification_events')
        .update({ is_read: true })
        .eq('teacher_id', effectiveTeacherId)
        .eq('is_read', false)
      error = res.error || null
    }
    if (error) {
      console.warn('mark-all-read failed:', error.message || error)
      showToast(isArabic ? 'تعذر حفظ حالة القراءة — حاول تاني.' : 'Could not save the read state — try again.', 'error')
      return
    }
    setEvents((prev) => prev.map((e) => ({ ...e, is_read: true })))
    setUnreadCount(0)
    setHiddenUnread(0)
  }

  // Swipe-to-remove (teacher request): optimistic local removal first so the
  // gesture feels instant, then delete on the server; if RLS forbids delete,
  // fall back to marking read so the unread state still clears.
  const removeEvent = async (event) => {
    setEvents((prev) => prev.filter((e) => e.id !== event.id))
    setUnreadCount((prev) => Math.max(0, prev - (event.is_read ? 0 : 1)))
    try {
      const { error } = await supabase.from('teacher_notification_events').delete().eq('id', event.id)
      if (error) {
        await supabase.from('teacher_notification_events').update({ is_read: true }).eq('id', event.id)
      }
    } catch { /* offline — stays removed locally for this session */ }
  }

  const eventTypeToCategory = {
    payment_recorded: 'payment',
    student_submission: 'performance',
    exam_completion: 'performance',
    student_insight: 'performance',
    assistant_request: 'general',
    other: 'general',
  }

  // Session/weekly/follow-up reports (استوديو التقارير + the auto session
  // report written at finish) carry «تقرير» in the title — filter them even
  // though they land with a generic event_type.
  const categoryOfEvent = (e) => {
    if (String(e.title || '').includes('تقرير')) return 'reports'
    return eventTypeToCategory[e.event_type] || 'general'
  }
  const eventIconOf = (e) => {
    const title = String(e.title || '')
    if (title.includes('تقرير جلسة')) return 'clipboard-list'
    if (title.includes('ملخص الأسبوع')) return 'bar-chart'
    if (title.includes('متابعة')) return 'alert-circle'
    return eventIcons[e.event_type] || eventIcons.other
  }

  const visibleBroadcasts = (broadcasts || []).filter((b) => b && !dismissedBroadcasts.includes(b.id))

  const totalUnread = unreadCount

  // PART 3 (handover): exactly ONE badge exists — on the shell bell. This
  // panel is the single source of truth for the unread count and reports it
  // upward; it never clears the count by merely being open.
  useEffect(() => { onUnreadChange?.(totalUnread) }, [totalUnread, onUnreadChange])

  const filteredEvents = categoryFilter === 'all'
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
  }, [filteredEvents])

  const eventIcons = {
    student_submission: 'send',
    exam_completion: 'file-text',
    payment_recorded: 'wallet',
    assistant_request: 'user',
    student_insight: 'lightbulb',
    other: 'bell',
  }

  // The panel CONTENT — mounted by the shell bell (desktop popover / phone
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
