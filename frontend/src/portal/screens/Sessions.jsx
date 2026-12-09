/**
 * Screen 5 — Sessions («الحصص») per Appendix A §4.5.
 * Next-session card (compact day card), «اللي فاتت» timeline with
 * present/absent dots and the attendance % in the section's more slot,
 * plus the surviving stage lecture table (migration 062).
 */
import { SubBar, SectionHead, Tag, Ltr, Footer } from '../ui'
import { attendancePercent, sessionTimeline } from '../derive'
import { formatDayTime, formatDay, WEEKDAYS } from '../format'

export default function Sessions({ portal, actions }) {
  const pct = attendancePercent(portal)
  const timeline = sessionTimeline(portal)
  const next = portal.upcomingSessions?.[0] || null
  const todaySession = portal.sessionToday
  const showNextCard = Boolean(todaySession || next)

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
          <div className="nk-timeline nk-fadein">
            {timeline.map((item) => (
              <div className="nk-tl-item" key={item.id || item.date}>
                <span className={`nk-tl-dot ${item.known ? (item.present ? '' : 'nk-absent') : 'nk-next'}`} />
                <p className="nk-tl-title">{item.title}</p>
                <p className="nk-tl-meta">{formatDayTime(item.date)}</p>
                {item.known && (
                  <div style={{ marginTop: 5 }}>
                    <Tag kind={item.present ? 'done' : 'late'}>{item.present ? 'حاضر' : 'غايب'}</Tag>
                  </div>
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
