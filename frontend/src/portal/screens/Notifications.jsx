/**
 * §7.1 — Notifications («الإشعارات»): جديد / أقدم rows, tap marks read +
 * opens the deep link, «تعليم الكل كمقروء», then the surviving activity feed
 * (emoji stripped from the row text — §1.5 no-emoji rule).
 */
import { SubBar, SectionHead, Footer } from '../ui'
import { formatDayTime } from '../format'

export default function Notifications({ portal, actions }) {
  const notifications = Array.isArray(portal.notifications) ? portal.notifications : []
  const unread = notifications.filter((n) => !n.is_read)
  const read = notifications.filter((n) => n.is_read)
  const activity = Array.isArray(portal.activity) ? portal.activity : []

  return (
    <>
      <SubBar
        title="الإشعارات"
        onBack={() => actions.go('home')}
      />
      <div className="nk-wrap nk-fadein">
        {unread.length > 0 && (
          <div style={{ display: 'flex', justifyContent: 'flex-start', marginTop: 4 }}>
            <button
              className="nk-morelink"
              style={{ marginInlineStart: 0 }}
              onClick={actions.markAllRead}
            >
              تعليم الكل كمقروء
            </button>
          </div>
        )}

        {notifications.length === 0 && <p className="nk-emptyline">مفيش إشعارات جديدة.</p>}

        {unread.length > 0 && (
          <>
            <SectionHead title="جديد" count={unread.length} />
            <div className="nk-list nk-fadein" style={{ padding: '0 14px' }}>
              {unread.map((n) => (
                <NotifRow key={n.id} n={n} unread onOpen={() => actions.openNotification(n)} />
              ))}
            </div>
          </>
        )}

        {read.length > 0 && (
          <>
            <SectionHead title="أقدم" />
            <div className="nk-list nk-fadein" style={{ padding: '0 14px' }}>
              {read.map((n) => (
                <NotifRow key={n.id} n={n} onOpen={() => actions.openNotification(n)} />
              ))}
            </div>
          </>
        )}

        {activity.length > 0 && (
          <>
            <SectionHead title="آخر النشاطات" />
            <div className="nk-list nk-fadein" style={{ padding: '0 14px' }}>
              {activity.map((item, i) => (
                <div className="nk-act-row" key={i}>
                  <span className="nk-act-dot" style={{ background: item.color || 'var(--nk-faint)' }} />
                  <div style={{ flex: 1, minWidth: 0 }}>
                    <p className="nk-act-text">{cleanActivityText(item.text)}</p>
                    {item.date && <p className="nk-act-date">{formatDayTime(item.date)}</p>}
                  </div>
                </div>
              ))}
            </div>
          </>
        )}

        {portal.parentPushEnabled && (
          <p className="nk-footnote" style={{ marginTop: 14 }}>الإشعارات مفعّلة على الجهاز ده</p>
        )}

        <Footer refreshedAt={portal.refreshedAt} />
      </div>
    </>
  )
}

function NotifRow({ n, unread, onOpen }) {
  return (
    <div
      className="nk-notif-row"
      onClick={onOpen}
      role="button"
      tabIndex={0}
      onKeyDown={(e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); onOpen() } }}
      style={{ cursor: 'pointer' }}
    >
      <span className={`nk-notif-dot ${unread ? '' : 'nk-read'}`} />
      <div style={{ flex: 1, minWidth: 0 }}>
        <p className={`nk-notif-title ${unread ? 'nk-unread' : ''}`}>{n.title}</p>
        {n.body && <p className="nk-notif-body">{n.body}</p>}
        {n.created_at && <p className="nk-notif-date">{formatDayTime(n.created_at)}</p>}
        {n.deep_link && n.deep_link.startsWith('http') && (
          <p className="nk-notif-date" style={{ color: 'var(--nk-gold-ink)', fontWeight: 700, marginTop: 4 }}>
            فتح الرابط
          </p>
        )}
      </div>
    </div>
  )
}

/** The old activity builder prefixed emoji (✔️ ✖️ ➕ ➖). The new design is
    line-icon/colour only — strip the glyphs, keep the words. */
function cleanActivityText(text) {
  return String(text || '')
    .replace(/[\u2714\u2716\u2795\u2796\u2705\u274C\uFE0F]/g, '')
    .trim()
}
