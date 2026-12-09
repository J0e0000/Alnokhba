import { ACalendar } from '../admin/icons'
import '../admin/admin.css'

/**
 * NkaSessionCard — Part 1 §3.4: the navy session card, the ONLY shadow in
 * the whole panel. OPEN QUESTION 1 boundary: the desktop arrangement (card
 * in a side column vs full-width with a counters strip) is one prop away —
 * `layout="inline"` (today) vs `layout="aside"`. The owner has not chosen;
 * nothing here treats either as final.
 */
export default function NkaSessionCard({ kicker, title, meta, presentCount, totalCount, onDetails, layout = 'inline' }) {
  return (
    <div
      className="nka-sessioncard"
      style={layout === 'aside' ? { width: 340, flexShrink: 0 } : { width: '100%' }}
      data-testid="nka-session-card"
    >
      {kicker && <div className="nka-kicker">{kicker}</div>}
      <div className="nka-title">{title}</div>
      {meta && <div className="nka-meta">{meta}</div>}
      <div className="nka-divider" />
      <div className="nka-footerrow">
        {totalCount > 0 ? (
          <span className="nka-chiponnavy">{presentCount} / {totalCount} حاضر</span>
        ) : <span />}
        {onDetails && (
          <button className="nka-daylink" onClick={onDetails}>
            تفاصيل الحصة <ACalendar size={13} />
          </button>
        )}
      </div>
    </div>
  )
}
