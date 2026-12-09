/**
 * Screen 4 — Results («النتائج») per Appendix A §4.4.
 * Stat strip (avg %, exam count, gap-to-group-average when available —
 * the portal payload carries no class average, so that cell hides),
 * exam cards, standalone exams, the surviving online-exam (057) entry,
 * and the monthly PDF row (generateStudentReportPDF, unchanged).
 */
import { SubBar, StatStrip, SectionHead, Row, Btn, ResultCard, Ltr, Footer } from '../ui'
import { IconDownload } from '../icons'
import { sortedExams, examAveragePct } from '../derive'
import { formatDay } from '../format'

export default function Results({ portal, actions }) {
  const exams = sortedExams(portal.examResults)
  const standalone = sortedExams(portal.standaloneExams || [])
  const online = Array.isArray(portal.onlineExams?.exams) ? portal.onlineExams.exams : []
  const avgPct = examAveragePct(exams)
  const downloading = actions.downloadingReport

  return (
    <>
      <SubBar title="النتائج" onBack={() => actions.go('home')} />
      <div className="nk-wrap nk-fadein">
        {exams.length === 0 && standalone.length === 0 ? (
          <>
            <SectionHead title="الامتحانات" />
            <p className="nk-emptyline">لسه مفيش نتائج.</p>
          </>
        ) : (
          <StatStrip
            cells={[
              { value: avgPct != null ? <Ltr>{avgPct}%</Ltr> : null, label: 'متوسطك' },
              { value: exams.length + standalone.length, label: 'امتحانات' },
              { value: null, label: 'عن متوسط المجموعة' }, // no class average in the payload → hidden by StatStrip
            ]}
          />
        )}

        {exams.length > 0 && (
          <>
            <SectionHead title="الامتحانات" count={exams.length} />
            <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
              {exams.map((e) => (
                <ResultCard
                  key={e.id}
                  title={e.title}
                  score={Number(e.total) || 0}
                  max={Number(e.max) || 0}
                  date={e.date ? formatDay(e.date) : ''}
                />
              ))}
            </div>
          </>
        )}

        {standalone.length > 0 && (
          <>
            <SectionHead title="امتحانات مستقلة" count={standalone.length} />
            <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
              {standalone.map((e) => (
                <ResultCard
                  key={e.id || `${e.title}-${e.date}`}
                  title={e.title}
                  score={Number(e.score) || 0}
                  max={Number(e.max) || 0}
                  date={e.date ? formatDay(e.date) : ''}
                  avgText="من إعداد المدرس"
                />
              ))}
            </div>
          </>
        )}

        {online.length > 0 && (
          <>
            <SectionHead title="امتحانات أونلاين" count={online.length} />
            <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
              {online.map((e) => {
                const my = e.my
                const done = my && my.status !== 'in_progress'
                const active = my && my.status === 'in_progress'
                const highlighted = e.id === actions.oeHighlightId
                return (
                  <div key={e.id} id={`oe-card-${e.id}`} className={`nk-oecard ${highlighted ? 'nk-highlight' : ''}`}>
                    <p style={{ margin: 0, fontSize: 13.5, fontWeight: 700, color: 'var(--nk-ink)' }}>{e.title}</p>
                    <p className="nk-oemeta">
                      {e.question_count} سؤال · {e.duration_minutes} دقيقة · الإجمالي {Number(e.max_score)}
                    </p>
                    {done && my.score != null && (
                      <p className="nk-oescore">
                        نتيجتك: <Ltr>{Number(my.score)} / {Number(my.max_score)}</Ltr>
                        {' '}({my.correct_count}/{my.question_count} صحيحة)
                        {my.status === 'expired' ? ' — انتهى الوقت واتصححت إجاباتك المحفوظة' : ''}
                      </p>
                    )}
                    {active && (
                      <p style={{ margin: '6px 0 0', fontSize: 12, fontWeight: 800, color: 'var(--nk-gold-ink)' }}>
                        عندك امتحان شغال — الوقت بيكمل حتى لو قفلت الصفحة
                      </p>
                    )}
                    {!done && e.available && (
                      <div style={{ marginTop: 10 }}>
                        <Btn onClick={() => actions.startOnlineExam(e)}>
                          {active ? 'استكمال الامتحان' : `ابدأ الامتحان (${e.duration_minutes} دقيقة)`}
                        </Btn>
                      </div>
                    )}
                    {!done && !e.available && <p className="nk-oemeta">الامتحان مقفول حاليًا</p>}
                    {highlighted && !done && (
                      <p style={{ margin: '6px 0 0', fontSize: 11.5, fontWeight: 800, color: 'var(--nk-gold-ink)' }}>
                        الامتحان اللي المستر بعتلك لينكه — دوس «ابدأ» لما تكون جاهز
                      </p>
                    )}
                  </div>
                )
              })}
            </div>
          </>
        )}

        <SectionHead title="تقرير الشهر" />
        <div className="nk-list nk-fadein">
          <Row
            title="تقرير الشهر"
            meta="الحضور والواجبات والدرجات · PDF"
            action={
              <Btn variant="ghost" onClick={actions.downloadReport} disabled={downloading} aria-label="تحميل تقرير الشهر">
                <IconDownload size={16} />
                {downloading ? 'جاري التحضير…' : 'تحميل'}
              </Btn>
            }
          />
        </div>

        <Footer refreshedAt={portal.refreshedAt} />
      </div>
    </>
  )
}
