/**
 * Screen 1 — Home («الرئيسية») per Appendix A §4.1, and the desktop
 * arrangement (§4.6) via the `desktop` prop: same components, different grid.
 */
import { Ltr, Greeting, NoticeStrip, DayCard, StatStrip, SectionHead, Row, Btn, Tag, ResultCard, QuietRow, Footer } from '../ui'
import { attendancePercent, rankOf, groupHomework, sortedExams, dayCardData } from '../derive'
import { formatDay } from '../format'

export default function Home({ portal, desktop, actions }) {
  const { student, teacherName, announcements, homework, examResults, lessonPrice, accessStatus } = portal
  const attendancePct = attendancePercent(portal)
  const rank = rankOf(portal)

  const subtitle = [student?.group_name, student?.stage, teacherName].filter(Boolean).join(' · ')
  const blocked = accessStatus && (accessStatus.entryAllowed === false || accessStatus.blockedByWarnings)

  const day = dayCardData(portal)

  const groups = groupHomework(homework)
  const openItems = [...groups.overdue, ...groups.today, ...groups.upcoming]
  const homeItems = openItems.slice(0, 3)

  const exams = sortedExams(examResults)
  const latest = exams[0] || null

  const newestAnnouncement = (announcements || [])[0] || null

  const requiredSection = (
    <>
      <SectionHead title="المطلوب منك" count={openItems.length} more={openItems.length > 3 ? 'كل الواجبات' : null} onMore={() => actions.go('homework')} />
      {openItems.length === 0 ? (
        <p className="nk-emptyline">مفيش واجبات مستنية منك دلوقتي.</p>
      ) : (
        <div className="nk-list nk-fadein">
          {homeItems.map((h) => {
            const overdue = groups.overdue.includes(h)
            const dueToday = groups.today.includes(h)
            return (
              <Row
                key={h.id}
                title={h.title}
                meta={h.due_date ? `${overdue ? 'كان مستحق' : 'مستحق'} ${formatDay(h.due_date)}` : undefined}
                tag={h.done || h.submission
                  ? <Tag kind="done">اتسلّم</Tag>
                  : overdue ? <Tag kind="late">فات موعده</Tag>
                  : dueToday ? <Tag kind="due">مستحق النهاردة</Tag>
                  : <Tag kind="soon">لسه</Tag>}
                action={!h.done && !h.submission ? (
                  <Btn variant={dueToday ? 'primary' : 'ghost'} onClick={() => actions.openSubmit(h)}>
                    سلّم
                  </Btn>
                ) : null}
                onClick={() => actions.openSubmit(h)}
              />
            )
          })}
        </div>
      )}
    </>
  )

  const lastResultSection = (
    <>
      <SectionHead title="آخر نتيجة" more="كل النتائج" onMore={() => actions.go('results')} />
      {latest ? (
        <div className="nk-fadein">
          <ResultCard
            title={latest.title}
            score={Number(latest.total) || 0}
            max={Number(latest.max) || 0}
            date={latest.date ? formatDay(latest.date) : ''}
          />
        </div>
      ) : (
        <p className="nk-emptyline">لسه مفيش نتائج.</p>
      )}
    </>
  )

  const upcomingRows = (portal.upcomingSessions || []).slice(0, 2)
  const footer = <Footer refreshedAt={portal.refreshedAt} />

  if (desktop) {
    // §4.6 — two-column main: day card + required actions | aside cards.
    return (
      <div className="nk-main-inner">
        <div className="nk-desktop-head">
          <div style={{ flex: 1 }}>
            <Greeting name={student?.name} subtitle={subtitle} />
          </div>
        </div>
        <div className="nk-content-grid">
          <div>
            {blocked ? (
              <BlockedCard accessStatus={accessStatus} />
            ) : (
              <DayCard
                kicker={day?.kicker || null}
                title={day?.title || 'مفيش حصص مجدولة'}
                meta={day?.meta || ''}
                countdown={day?.countdown || null}
                onDetails={day?.session ? () => actions.openSessionSheet(day.session) : undefined}
              />
            )}
            <div style={{ marginTop: 22 }}>{requiredSection}</div>
            <div>{lastResultSection}</div>
          </div>
          <div className="nk-aside-stack">
            {newestAnnouncement && (
              <div className="nk-aside-card">
                <h4>{newestAnnouncement.title || 'إعلان'}</h4>
                <div className="nk-notice-body" style={{ marginTop: 4 }}>{newestAnnouncement.message || ''}</div>
              </div>
            )}
            <div className="nk-aside-card">
              <h4>الحصص الجاية</h4>
              {upcomingRows.length ? upcomingRows.map((d, i) => (
                <div key={i} className="nk-row" style={{ padding: '10px 0' }}>
                  <div className="nk-row-main">
                    <p className="nk-row-title">الحصة القادمة</p>
                    <p className="nk-row-meta">{formatDay(d)}</p>
                  </div>
                </div>
              )) : <p className="nk-emptyline">لسه مفيش حصص مجدولة.</p>}
            </div>
            <div className="nk-aside-card">
              <h4>الشهر ده</h4>
              <div style={{ display: 'flex', gap: 18, marginTop: 6 }}>
                <StatCell value={attendancePct != null ? <Ltr>{attendancePct}%</Ltr> : null} label="حضور" />
                <StatCell value={student?.points ?? 0} label="نقطة" />
                <StatCell value={rank != null ? <Ltr>{rank}</Ltr> : null} label="الترتيب" />
              </div>
            </div>
            {actions.showQuiet && (
              <QuietRow text="عايز تعرف نتيجتك أول واحد؟ فعّل الإشعارات." onAction={actions.enablePush} onDismiss={actions.dismissQuiet} />
            )}
            {actions.pushMessage && <p className="nk-footnote">{actions.pushMessage}</p>}
            {footer}
          </div>
        </div>
      </div>
    )
  }

  // ── Mobile (the design) ──
  return (
    <div className="nk-wrap nk-fadein">
      <Greeting name={student?.name} subtitle={subtitle} />
      {blocked ? (
        <BlockedCard accessStatus={accessStatus} />
      ) : (
        <>
          {newestAnnouncement && (
            <NoticeStrip
              title={newestAnnouncement.title || 'إعلان'}
              body={newestAnnouncement.message || ''}
              hasMore={(announcements || []).length > 1}
              onClick={() => actions.go('notifications')}
            />
          )}
          <DayCard
            kicker={day?.kicker || null}
            title={day?.title || 'مفيش حصص مجدولة'}
            meta={day?.meta || ''}
            countdown={day?.countdown || null}
            onDetails={day?.session ? () => actions.openSessionSheet(day.session) : undefined}
          />
        </>
      )}
      <StatStrip
        cells={[
          { value: student?.points ?? 0, label: 'نقطة' },
          { value: attendancePct != null ? <Ltr>{attendancePct}%</Ltr> : null, label: 'حضور' },
          { value: rank != null ? <Ltr>{rank}</Ltr> : null, label: 'الترتيب في المجموعة' },
        ]}
      />
      <div>{requiredSection}</div>
      <div>{lastResultSection}</div>
      <SectionHead title="الحصص الجاية" more="الجدول" onMore={() => actions.go('sessions')} />
      {upcomingRows.length ? (
        <div className="nk-list nk-fadein">
          {upcomingRows.map((d, i) => (
            <Row key={i} title="الحصة القادمة" meta={formatDay(d)} onClick={() => actions.go('sessions')} chevron />
          ))}
        </div>
      ) : (
        <p className="nk-emptyline">لسه مفيش حصص مجدولة.</p>
      )}
      <div className="nk-list nk-fadein" style={{ marginTop: 26 }}>
        <Row
          title="بطاقة الحضور (QR)"
          meta="اعرضها عند باب القاعة عشان تتسجل حاضر"
          onClick={actions.openQR}
          chevron
        />
        {lessonPrice ? (
          <Row
            title="حساب الحصص"
            meta={paymentsMeta(portal)}
            onClick={actions.openPayments}
            chevron
          />
        ) : null}
      </div>
      {actions.showQuiet && (
        <QuietRow text="عايز تعرف نتيجتك أول واحد؟ فعّل الإشعارات على الموبايل." onAction={actions.enablePush} onDismiss={actions.dismissQuiet} />
      )}
      {actions.pushMessage && <p className="nk-footnote" style={{ marginTop: 8 }}>{actions.pushMessage}</p>}
      {footer}
    </div>
  )
}

function StatCell({ value, label }) {
  if (value == null || value === '') return null
  return (
    <div>
      <div style={{ fontSize: 15, fontWeight: 800, color: 'var(--nk-navy)' }}>{value}</div>
      <div style={{ fontSize: 10.5, color: 'var(--nk-faint)' }}>{label}</div>
    </div>
  )
}

/** §4.1 rule 10 — «الشهر ده: 240 جنيه · منتظم» or the outstanding amount. */
function paymentsMeta(portal) {
  const price = Number(portal?.lessonPrice || 0)
  const paid = Number(portal?.paymentSummary?.totalPaid || 0)
  const remaining = Math.max(0, price - paid)
  if (remaining <= 0) return `الشهر ده: ${paid} جنيه · منتظم`
  return `المتبقي: ${remaining} جنيه`
}

function BlockedCard({ accessStatus }) {
  return (
    <div className="nk-blocked">
      <h3>الدخول موقوف</h3>
      <p>{blockedReason(accessStatus)}كلّم المدرس.</p>
    </div>
  )
}

function blockedReason(accessStatus) {
  if (!accessStatus) return ''
  if (accessStatus.blockedByWarnings) return `ممنوع الدخول بعد ${accessStatus.warnings} إنذارات. `
  if (accessStatus.entryAllowed === false) {
    const price = Number(accessStatus.lessonPrice || 0)
    const paid = Number(accessStatus.totalPaid || 0)
    const remaining = Math.max(0, price - paid)
    return remaining > 0 ? `الدفع مطلوب — المتبقي ${remaining} ج.م. ` : 'الحساب موقوف حاليًا. '
  }
  return 'الحساب موقوف حاليًا. '
}
