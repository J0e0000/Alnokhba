/**
 * Portal shared components — Appendix A §3. Each component maps 1:1 onto a
 * spec section; measurements live in portal.css.
 */
import { useEffect } from 'react'
import { formatFooterTime } from './format'
import { IconBell, IconChevronLeft, IconChevronRight, IconX, IconHome, IconBook, IconChart, IconCalendar } from './icons'

/** §8.3 — isolate a numeric pair / signed / percent value so it never flips. */
export function Ltr({ children }) {
  return <span dir="ltr" style={{ unicodeBidi: 'isolate', display: 'inline-block' }}>{children}</span>
}

/** §3.1 — sticky top bar, mobile/tablet. */
export function TopBar({ logoUrl, unread, onBell, error }) {
  return (
    <>
      {error && <div style={{ padding: '0' }} className="nk-wrap"><div className="nk-errorstrip" role="alert">{error}</div></div>}
      <div className="nk-topbar">
        <div className="nk-brand">
          <img src={logoUrl} alt="" />
          <span>بوابة الطالب</span>
        </div>
        <span className="nk-spacer" />
        <button className="nk-bell" onClick={onBell} aria-label="الإشعارات">
          <IconBell size={18} />
          {unread > 0 && <span className="nk-bell-dot" />}
        </button>
      </div>
    </>
  )
}

/** §3.2 — sub-page top bar with back (chevron points right = back in RTL). */
export function SubBar({ title, onBack }) {
  return (
    <div className="nk-subbar nk-wrap" style={{ paddingTop: 14 }}>
      <button className="nk-back" onClick={onBack} aria-label="رجوع">
        <IconChevronRight size={18} />
      </button>
      <h1 className="nk-page-title">{title}</h1>
    </div>
  )
}

/** §3.3 — greeting block (home only). Long names drop to 19/800, never wrap. */
export function Greeting({ name, subtitle }) {
  const short = String(name || '').trim().split(/\s+/)[0] || 'طالبنا'
  const long = String(name || '').length > 24
  return (
    <div className="nk-greeting">
      <h1 style={long ? { fontSize: 19 } : undefined}>أهلاً {short}</h1>
      {subtitle && <div className="nk-sub">{subtitle}</div>}
    </div>
  )
}

/** §3.4 — announcement notice strip; the whole strip is a tap target. */
export function NoticeStrip({ title, body, hasMore, onClick }) {
  return (
    <button className="nk-notice nk-fadein" onClick={onClick} type="button">
      <span className="nk-notice-bar" />
      <span style={{ flex: 1, minWidth: 0 }}>
        <span className="nk-notice-title" style={{ display: 'block' }}>{title}</span>
        <span className="nk-notice-body" style={{ display: '-webkit-box' }}>{body}{hasMore ? '…' : ''}</span>
      </span>
    </button>
  )
}

/** §3.5 — the navy day card: the ONE shadow in the design. */
export function DayCard({ kicker, title, meta, countdown, onDetails, compact }) {
  return (
    <div className="nk-daycard nk-fadein" style={compact ? { padding: 16 } : undefined}>
      {kicker && <div className="nk-kicker">{kicker}</div>}
      <div className="nk-title" style={compact ? { fontSize: 17 } : undefined}>{title}</div>
      {meta && <div className="nk-meta">{meta}</div>}
      {(countdown || onDetails) && (
        <div className="nk-dayfooter">
          {countdown ? <span className="nk-countdown">{countdown}</span> : <span />}
          {onDetails && (
            <button className="nk-daylink" onClick={onDetails}>
              تفاصيل الحصة <IconChevronLeft size={13} />
            </button>
          )}
        </div>
      )}
    </div>
  )
}

/** §3.6 — stat strip; hides entirely under two cells (§4.1 rule 5). */
export function StatStrip({ cells }) {
  const visible = (cells || []).filter((c) => c && c.value != null && c.value !== '')
  if (visible.length < 2) return null
  return (
    <div className="nk-statstrip nk-fadein">
      {visible.map((c, i) => (
        <div className="nk-statcell" key={i}>
          <div className="nk-v">{c.value}</div>
          <div className="nk-l">{c.label}</div>
        </div>
      ))}
    </div>
  )
}

/** §3.7 — section head with optional count badge + "more" link (or aside text). */
export function SectionHead({ title, count, more, onMore, aside }) {
  return (
    <div className="nk-secthead">
      <h3>{title}</h3>
      {count > 0 && <span className="nk-countbadge"><Ltr>{count}</Ltr></span>}
      {more && onMore && (
        <button className="nk-morelink" onClick={onMore}>{more}</button>
      )}
      {aside && <span className="nk-morelink" style={{ cursor: 'default' }}>{aside}</span>}
    </div>
  )
}

/** §3.8 — list row inside a card; rows navigate, the action stops propagation. */
export function Row({ title, meta, tag, action, onClick, chevron }) {
  const clickable = typeof onClick === 'function'
  return (
    <div
      className="nk-row"
      onClick={onClick}
      role={clickable ? 'button' : undefined}
      tabIndex={clickable ? 0 : undefined}
      onKeyDown={clickable ? (e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); onClick() } } : undefined}
      style={clickable ? { cursor: 'pointer' } : undefined}
    >
      <div className="nk-row-main">
        <p className="nk-row-title">{title}</p>
        {meta && <p className="nk-row-meta">{meta}</p>}
        {tag && <div style={{ marginTop: 5 }}>{tag}</div>}
      </div>
      {action && <div className="nk-row-action" onClick={(e) => e.stopPropagation()}>{action}</div>}
      {chevron && <span className="nk-rowchevron"><IconChevronLeft size={14} /></span>}
    </div>
  )
}

/** §3.9 — buttons. variant: primary | ghost | gold */
export function Btn({ variant = 'primary', block, children, ...rest }) {
  const cls = ['nk-btn', variant === 'primary' ? 'nk-primary' : variant === 'ghost' ? 'nk-ghost' : variant === 'gold' ? 'nk-goldbtn' : '', block ? 'nk-block' : ''].join(' ')
  return <button className={cls} {...rest}>{children}</button>
}

/** §3.10 — tag. kind: due | late | done | soon | neutral */
export function Tag({ kind = 'neutral', children }) {
  return <span className={`nk-tag nk-${kind}`}>{children}</span>
}

/** §3.11 — result card with the gold progress bar (fills from inline start). */
export function ResultCard({ title, score, max, date, avgText }) {
  const ratio = max > 0 ? Math.min(100, Math.max(0, Math.round((score / max) * 100))) : 0
  return (
    <div className="nk-resultcard nk-fadein">
      <div className="nk-rtop">
        <p className="nk-rtitle">{title}</p>
        <div className="nk-rscore">
          <Ltr>{score} / {max}</Ltr>
        </div>
      </div>
      <div className="nk-progress" aria-hidden="true">
        <div className="nk-fill" style={{ width: `${ratio}%` }} />
      </div>
      <div className="nk-rmeta">
        <span>{avgText || ''}</span>
        {date && <span>{date}</span>}
      </div>
    </div>
  )
}

/** §3.12 — the quiet push row. Replaces every modal/banner ask.
    Dismissal (✕) stores the persistent flag per §6.1 and it never returns. */
export function QuietRow({ text = 'عايز تعرف نتيجتك أول واحد؟ فعّل الإشعارات على الموبايل.', action = 'تفعيل', onAction, onDismiss }) {
  return (
    <div className="nk-quiet">
      <div className="nk-quiet-text">{text}</div>
      <button className="nk-quiet-action" onClick={onAction}>{action}</button>
      {onDismiss && (
        <button className="nk-sheet-close" onClick={onDismiss} aria-label="إخفاء الطلب" style={{ width: 28, height: 28 }}>
          <IconX size={12} />
        </button>
      )}
    </div>
  )
}

/** §3.13 — footer with the last successful refresh time. */
export function Footer({ refreshedAt }) {
  return (
    <p className="nk-footer">
      بوابة النخبة · آخر تحديث <Ltr>{formatFooterTime(refreshedAt) || ''}</Ltr>
    </p>
  )
}

/** §3.14 — fixed bottom nav, four tabs, RTL order الرئيسية → الحصص. */
export function BottomNav({ screen, onGo }) {
  const items = [
    { key: 'home', label: 'الرئيسية', Icon: IconHome },
    { key: 'homework', label: 'الواجبات', Icon: IconBook },
    { key: 'results', label: 'النتائج', Icon: IconChart },
    { key: 'sessions', label: 'الحصص', Icon: IconCalendar },
  ]
  return (
    <nav className="nk-nav" aria-label="التنقل الرئيسي">
      <div className="nk-nav-inner">
        {items.map(({ key, label, Icon: I }) => (
          <button key={key} className={`nk-navitem ${screen === key ? 'nk-active' : ''}`} onClick={() => onGo(key)}>
            <I size={21} />
            <span>{label}</span>
          </button>
        ))}
      </div>
    </nav>
  )
}

/** §3.15 — desktop rail (≥1024). Nav + student card pinned to the bottom. */
export function Rail({ logoUrl, student, screen, onGo, unread, onBell }) {
  const items = [
    { key: 'home', label: 'الرئيسية' },
    { key: 'homework', label: 'الواجبات' },
    { key: 'results', label: 'النتائج' },
    { key: 'sessions', label: 'الحصص' },
    { key: 'notifications', label: 'الإشعارات' },
  ]
  return (
    <aside className="nk-rail">
      <div className="nk-railbrand">
        <img src={logoUrl} alt="" />
        <b>بوابة الطالب</b>
        <span className="nk-spacer" />
        <button className="nk-bell" onClick={onBell} aria-label="الإشعارات">
          <IconBell size={18} />
          {unread > 0 && <span className="nk-bell-dot" />}
        </button>
      </div>
      <nav className="nk-railnav" aria-label="التنقل الرئيسي">
        {items.map((it) => (
          <button key={it.key} className={`nk-railitem ${screen === it.key ? 'nk-active' : ''}`} onClick={() => onGo(it.key)}>
            {it.label}
          </button>
        ))}
      </nav>
      <div className="nk-spacer" style={{ flex: 1 }} />
      <div className="nk-railstudent">
        <div className="nk-avatar">{(student?.name || '؟').trim().charAt(0)}</div>
        <div style={{ minWidth: 0 }}>
          <div className="nk-sname" style={{ whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>{student?.name || ''}</div>
          {student?.group_name && <div className="nk-sgroup">{student.group_name}</div>}
        </div>
      </div>
    </aside>
  )
}

/** §6.8 — sheet: bottom sheet on mobile, centred dialog on desktop. */
export function Sheet({ title, onClose, children }) {
  useEffect(() => {
    const onKey = (e) => { if (e.key === 'Escape') onClose() }
    document.addEventListener('keydown', onKey)
    return () => document.removeEventListener('keydown', onKey)
  }, [onClose])
  return (
    <div className="nk-sheet-overlay" onClick={onClose}>
      <div className="nk-sheet" onClick={(e) => e.stopPropagation()} role="dialog" aria-modal="true" aria-label={title}>
        <div className="nk-sheet-handle" />
        <div className="nk-sheet-head">
          <h3>{title}</h3>
          <button className="nk-sheet-close" onClick={onClose} aria-label="إغلاق"><IconX size={14} /></button>
        </div>
        {children}
      </div>
    </div>
  )
}
