/**
 * Screen 5 — Sessions («الحصص») per Appendix A §4.5.
 * Next-session day card (with group + time meta), and «اللي فاتت» as a
 * responsive card grid (2026-12 redesign): the old vertical list reused the
 * class `nk-timeline`, which the teacher app's horizontal roadmap in
 * index.css also defines — the global `display:flex` won and collapsed the
 * history into a squeezed horizontal strip (owner report). Unique
 * `nk-past-*` classes + a proper grid now, readable on phone and desktop.
 */
import { SubBar, SectionHead, Tag, Ltr, Footer } from '../ui'
import { attendancePercent, sessionTimeline } from '../derive'
import { formatDay, formatTime, WEEKDAYS } from '../format'

/** Date-only strings ('YYYY-MM-DD') parse at noon — never fake a 12:00 م time. */
const hasClockTime = (value) => !/^\d{4}-\d{2}-\d{2}$/.test(String(value || ''))

export default function Sessions({ portal, actions }) {
  const pct = attendancePercent(portal)
  const timeline = sessionTimeline(portal)
  const next = portal.upcomingSessions?.[0] || null
  const todaySession = portal.sessionToday
  const showNextCard = Boolean(todaySession || next)
  const nextMeta = todaySession
    ? [todaySession.group_name, hasClockTime(todaySession.session_date) ? formatTime(todaySession.session_date) : ''].filter(Boolean).join(' · ')
    : ''

  return (
    <>
      <SubBar title="الحصص" onBack={() => actions.go('home')} />
      <div className="nk-wrap nk-fadein">
        {showNextCard ? (
          <div className="nk-daycard" style={{ padding: 16, marginTop: 6 }}>
            <div className="nk-kicker">
              {todaySession ? `النهاردة · ${formatDay(todaySession.session_date || new Date())}` : `الجاية · ${formatDay(next)}`}
            </div>
            <div className="nk-title" style={{ fontSize: 17 }}>
              {todaySession?.lesson_topic || (todaySession ? 'حصة النهاردة' : 'الحصة القادمة')}
            </div>
            {nextMeta && <div className="nk-meta" style={{ marginTop: 6 }}>{nextMeta}</div>}
            {(todaySession?.started_at || todaySession?.status === 'open') && (
              <div className="nk-dayfooter" style={{ marginTop: 12, paddingTop: 10 }}>
                <span className="nk-countdown">{todaySession.status === 'open' ? 'بدأت' : ''}</span>
              </div>
            )}
          </div>
        ) : null}

        <SectionHead title="اللي فاتت" aside={pct != null ? <>حضورك <Ltr>{pct}%</Ltr></> : null} />
        {timeline.length === 0 ? (
          <p className="nk-emptyline">لسه مفيش حصص مسجلة.</p>
        ) : (
          <div className="nk-past-grid nk-fadein">
            {timeline.map((item) => (
              <div
                key={item.id || item.date}
                className={`nk-past-card ${item.known ? (item.present ? 'nk-past-present' : 'nk-past-absent') : ''}`}
              >
                <div className="nk-past-top">
                  <span className="nk-past-date">{formatDay(item.date)}</span>
                  {item.known
                    ? <Tag kind={item.present ? 'done' : 'late'}>{item.present ? 'حاضر' : 'غايب'}</Tag>
                    : <Tag kind="neutral">بدون تسجيل</Tag>}
                </div>
                <p className="nk-past-title">{item.title}</p>
                {hasClockTime(item.date) && (
                  <p className="nk-past-meta"><Ltr>{formatTime(item.date)}</Ltr></p>
                )}
              </div>
            ))}
          </div>
        )}

        {/* Surviving feature (062): the stage's weekly lecture table. */}
        {portal.stageSchedule && portal.stageSchedule.length > 0 && (
          <>
            <SectionHead title={portal.stageName ? `جدول محاضرات ${portal.stageName}` : 'جدول محاضرات مرحلتك'} />
            <div className="nk-list nk-fadein" style={{ padding: '6px 14px' }}>
              <table className="nk-table">
                <thead>
                  <tr>
                    <th>اليوم</th>
                    <th>المجموعة</th>
                  </tr>
                </thead>
                <tbody>
                  {portal.stageSchedule.map((row, i) => {
                    const isToday = row.weekday === new Date().getDay()
                    return (
                      <tr key={`${row.weekday}-${row.group_name}-${i}`}>
                        <td>
                          {WEEKDAYS[row.weekday] || String(row.weekday)}
                          {isToday && <span className="nk-today-badge">النهاردة</span>}
                        </td>
                        <td>{row.group_name || '—'}</td>
                      </tr>
                    )
                  })}
                </tbody>
              </table>
            </div>
          </>
        )}

        <Footer refreshedAt={portal.refreshedAt} />
      </div>
    </>
  )
}
