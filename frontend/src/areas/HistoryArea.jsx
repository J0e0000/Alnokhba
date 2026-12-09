import Icon, { hasIcon } from '../components/icons'
import { useMemo, useState } from 'react'
import { useEffect } from 'react'
import { useWorkspace, normalizeArabicSearch } from '../store/WorkspaceStore'
import { useUI } from '../shell/UIContext'
import { supabase } from '../lib/supabaseClient'
import { getStudentRank, getStudentRankPosition, normalizeEgyptianPhone, buildWhatsAppUrl, openWhatsAppUrl, checkAcademicWarning } from '../lib/helpers'
import { weeklyAttendanceForStudent, WEEKLY_STATUS_LABEL } from '../lib/week'
import { generateStudentReportPDF } from '../lib/qrPdfWhatsApp'
import StudentModal from '../components/StudentModal'
import StudentQRModal from '../components/StudentQRModal'

// ═══════════════════════════════════════════════════════════════════════════
// STUDENT HISTORY (rule 21) — quick reference, deliberately NOT a dashboard.
// Search (name / code / phone) → pick a student → compact historical profile
// with WhatsApp / Call. Kept separate from the Session Pipeline.
// ═══════════════════════════════════════════════════════════════════════════
export default function HistoryArea() {
  const ws = useWorkspace()
  const ui = useUI()
  const { isArabic } = ws
  const [search, setSearch] = useState('')
  const [selectedId, setSelectedId] = useState(null)
  const [behaviorLogs, setBehaviorLogs] = useState([])
  const [loadingLogs, setLoadingLogs] = useState(false)
  const [editOpen, setEditOpen] = useState(false)
  const [qrOpen, setQrOpen] = useState(false)
  const [pdfBusy, setPdfBusy] = useState(false)

  // Deep-open support: clicking a student's NAME anywhere (e.g. Students tab)
  // jumps here and opens that student's profile directly (read-only surface).
  useEffect(() => {
    if (ui.historyStudentId) {
      setSelectedId(ui.historyStudentId)
      ui.clearHistoryStudent()
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ui.historyStudentId])

  // Task 42: البحث التاريخي يشمل المؤرشفين كذلك — المدرس ممكن يدور على طالب
  // قديم مؤرشف عشان يشوف سجله (مفيش قائمة المؤرشفين هنا — بحث بس).
  const allPool = useMemo(() => [...ws.students, ...(ws.archivedStudents || [])], [ws.students, ws.archivedStudents])

  const matches = useMemo(() => {
    const q = normalizeArabicSearch(search)
    if (!q) return []
    return allPool.filter((s) => normalizeArabicSearch([s.name, s.code, s.phone].filter(Boolean).join(' ')).includes(q)).slice(0, 8)
  }, [allPool, search])

  const student = allPool.find((s) => s.id === selectedId) || null

  useEffect(() => {
    let alive = true
    if (!student) { setBehaviorLogs([]); return }
    setLoadingLogs(true)
    supabase.from('behavior_logs').select('*').eq('teacher_id', ws.effectiveTeacherId || undefined).eq('student_id', student.id).order('created_at', { ascending: false }).limit(30)
      .then(({ data }) => { if (alive) { setBehaviorLogs(data || []); setLoadingLogs(false) } })
      .catch(() => { if (alive) setLoadingLogs(false) })
    return () => { alive = false }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [selectedId, student?.id])

  const attendanceHistory = useMemo(() => {
    if (!student) return []
    return (ws.allAttendance || []).filter((r) => r.student_id === student.id).slice(0, 20)
  }, [ws.allAttendance, student])

  const examHistory = useMemo(() => (student ? ws.examScoresByStudent[student.id] || [] : []), [ws.examScoresByStudent, student])

  if (!student) {
    return (
      <div>
        <h1 className="text-lg font-black mb-1">{isArabic ? 'سجل الطالب' : 'Student history'}</h1>
        <p className="text-[.74rem] text-fg-muted mb-4">{isArabic ? 'ابحث بالاسم أو الكود أو الهاتف لعرض السجل السريع.' : 'Search by name, code, or phone for a quick history view.'}</p>
        <input
          className="glass-input rounded-xl px-4 py-3 text-sm w-full max-w-md"
          placeholder={isArabic ? 'اكتب الاسم أو الكود أو الهاتف...' : 'Search name / code / phone...'}
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          autoFocus
        />
        <div className="grid gap-2 mt-4 max-w-md">
          {matches.map((s, i) => (
            <button key={`${s.id}-${i}`} className="nk-row w-full text-right" onClick={() => setSelectedId(s.id)}>
              <span className="min-w-0">
                <b className="truncate">{s.name}</b>
                <small>{s.code || ''}{s.group_name ? ` · ${s.group_name}` : ''}{s.phone ? ` · ${s.phone}` : ''}</small>
              </span>
              {s.archived
                ? <span className="nk-pill nk-pill-neutral"><Icon name="archive" size={13} style={{ marginInlineEnd: 4, verticalAlign: '-0.15em' }} />{isArabic ? 'مؤرشف' : 'Archived'}</span>
                : <span className="nk-pill nk-pill-gold">{getStudentRank(s.points || 0, ws.ranks)}</span>}
            </button>
          ))}
          {search && matches.length === 0 && <p className="text-center py-6 text-sm text-fg-muted">{isArabic ? 'لا نتائج' : 'No results'}</p>}
        </div>
      </div>
    )
  }

  const rank = getStudentRank(student.points || 0, ws.ranks)
  const position = getStudentRankPosition(student.id, ws.students)
  const phone = normalizeEgyptianPhone(student.phone)
  const waUrl = phone ? buildWhatsAppUrl(phone, (ws.settings?.msg_welcome || 'مرحبًا {studentName}').replace('{studentName}', student.name)) : null
  const presentCount = attendanceHistory.filter((r) => r.status === 'حاضر').length
  const absentCount = attendanceHistory.filter((r) => r.status === 'غائب').length
  const attendancePct = presentCount + absentCount > 0 ? Math.round((presentCount / (presentCount + absentCount)) * 100) : null
  const academicWarning = checkAcademicWarning(examHistory)

  // 📄 تقرير PDF من ملف الطالب: نفس تقرير المتابعة المُوثّق (هوية الطالب +
  // هوية النخبة) — الدرجات والحضور والسرد التحليلي كلها داخل الـ PDF.
  const downloadStudentPdf = async () => {
    if (pdfBusy || !student?.id) return
    setPdfBusy(true)
    try {
      const res = await generateStudentReportPDF(student, {
        ranks: ws.ranks,
        allStudents: ws.students,
        examScores: ws.examScoresByStudent[student.id] || [],
        download: true,
      })
      if (res?.success) ws.showToast?.(isArabic ? 'تم تحميل تقرير الطالب PDF' : 'Student report PDF downloaded', 'success')
      else ws.showToast?.(isArabic ? 'تعذر توليد الـ PDF — حاول تاني' : 'Could not generate the PDF — try again', 'error')
    } finally { setPdfBusy(false) }
  }

  return (
    <div>
      <button className="btn-ghost rounded-xl px-4 py-2 text-[.75rem] font-extrabold mb-4" onClick={() => { setSelectedId(null); setSearch('') }}>
        → {isArabic ? 'بحث آخر' : 'New search'}
      </button>

      <div className="glass-card p-5 mb-4">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <h2 className="text-lg font-black m-0">{student.name}</h2>
            <p className="text-[.74rem] text-fg-muted m-0 mt-1">
              {student.code || ''}{student.group_name ? ` · ${student.group_name}` : ''}{student.stage ? ` · ${student.stage}` : ''}
            </p>
          </div>
          <div className="flex flex-wrap gap-2">
            {waUrl && (
              <a className="action-button !min-h-[2.7rem] !min-w-0 !px-4 text-[.75rem]" style={{ background: '#0c6b50', borderColor: '#0c6b50', color: '#fff' }} href={waUrl} target="_blank" rel="noreferrer">
                <Icon name="phone" size={15} style={{ marginInlineEnd: 6, verticalAlign: '-0.2em' }} />WhatsApp
              </a>
            )}
            {phone && (
              <a className="action-button !min-h-[2.7rem] !min-w-0 !px-4 text-[.75rem]" href={`tel:+${phone}`} style={{ background: 'var(--info-bg)', color: 'var(--info-strong)', borderColor: 'var(--info-border)' }}>
                <Icon name="phone" size={15} style={{ marginInlineEnd: 6, verticalAlign: '-0.2em' }} />{isArabic ? 'اتصال' : 'Call'}
              </a>
            )}
            <button
              className="action-button !min-h-[2.7rem] !min-w-0 !px-4 text-[.75rem]"
              style={{ background: 'var(--info-bg)', color: 'var(--info-strong)', borderColor: 'var(--info-border)' }}
              onClick={() => setQrOpen(true)}
              title={isArabic ? 'رابط البوابة — نسخ / إرسال / تحميل QR' : 'Portal link — copy / send / download QR'}
            >QR</button>
            <button
              className="btn-gold action-button !min-h-[2.7rem] !min-w-0 !px-4 text-[.75rem]"
              onClick={downloadStudentPdf}
              disabled={pdfBusy}
              title={isArabic ? 'تقرير متابعة الطالب — PDF بالهوية الرسمية' : 'Student follow-up report — branded PDF'}
            >
              {pdfBusy ? (isArabic ? '… جاري التجهيز' : 'Preparing…') : `${isArabic ? 'تقرير PDF' : 'PDF report'}`}
            </button>
            <button className="btn-ghost action-button !min-h-[2.7rem] !min-w-0 !px-4 text-[.75rem]" onClick={() => setEditOpen(true)}>
              <Icon name="pencil" size={15} style={{ marginInlineEnd: 6, verticalAlign: '-0.2em' }} />{isArabic ? 'تعديل البيانات' : 'Edit details'}
            </button>
          </div>
        </div>
        <div className="flex flex-wrap gap-1.5 mt-4">
          <span className="nk-pill nk-pill-gold">{rank} · {student.points || 0} {isArabic ? 'نقطة' : 'pts'}</span>
          <span className="nk-pill nk-pill-neutral">{isArabic ? 'الترتيب' : 'Rank'}: {position}</span>
          {(student.warnings || 0) > 0 && <span className="nk-pill nk-pill-danger"><Icon name="alert-circle" size={13} style={{ marginInlineEnd: 4, verticalAlign: '-0.15em' }} />{isArabic ? 'إنذارات' : 'Warnings'}: {student.warnings}</span>}
          {attendancePct !== null && <span className={`nk-pill ${attendancePct >= 75 ? 'nk-pill-live' : 'nk-pill-pending'}`}>{isArabic ? 'نسبة الحضور' : 'Attendance'}: {attendancePct}%</span>}
          {(() => {
            // DERIVED weekly attendance (Friday → Thursday, spec 17–20): read
            // straight from session attendance records — never stored, never
            // overwrites session history. attended > absent > not recorded.
            const weekly = weeklyAttendanceForStudent(ws.allAttendance || [], student.id)
            const label = WEEKLY_STATUS_LABEL[weekly.status]
            return (
              <span className={`nk-pill ${weekly.status === 'attended' ? 'nk-pill-live' : weekly.status === 'absent' ? 'nk-pill-danger' : 'nk-pill-neutral'}`} title={isArabic ? `الأسبوع: ${weekly.weekStart} ← ${weekly.weekEnd}` : `Week: ${weekly.weekStart} → ${weekly.weekEnd}`}>
                {isArabic ? label.ar : label.en}{weekly.recorded > 0 ? ` · ${weekly.present}/${weekly.recorded}` : ''}
              </span>
            )
          })()}
          {academicWarning && <span className="nk-pill nk-pill-danger"><Icon name="alert-circle" size={13} style={{ marginInlineEnd: 4, verticalAlign: '-0.15em' }} />{isArabic ? 'إنذار أكاديمي' : 'Academic warning'}</span>}
        </div>
      </div>

      <div className="grid md:grid-cols-2 gap-4">
        <section className="glass-card p-4">
          <h3 className="text-[.85rem] font-extrabold mt-0 mb-3">{isArabic ? 'سجل الحضور (أحدث 20)' : 'Attendance (latest 20)'}</h3>
          {attendanceHistory.length === 0 ? (
            <p className="text-[.74rem] text-fg-muted m-0">{isArabic ? 'لا يوجد سجل حضور بعد' : 'No attendance records yet'}</p>
          ) : (
            <div className="flex flex-wrap gap-1.5">
              {attendanceHistory.map((r, i) => (
                <span key={`${r.id || 'r'}-${r.lesson_session_id || ''}-${i}`} className={`nk-pill ${r.status === 'حاضر' ? 'nk-pill-live' : r.status === 'غائب' ? 'nk-pill-danger' : 'nk-pill-neutral'}`} title={r.recorded_at ? new Date(r.recorded_at).toLocaleDateString('ar-EG-u-nu-latn') : ''}>
                  {r.status === 'حاضر' ? '✓' : r.status === 'غائب' ? '✗' : '○'} {r.recorded_at ? new Date(r.recorded_at).toLocaleDateString('ar-EG-u-nu-latn', { day: 'numeric', month: 'short' }) : ''}
                </span>
              ))}
            </div>
          )}
        </section>

        <section className="glass-card p-4">
          <h3 className="text-[.85rem] font-extrabold mt-0 mb-3">{isArabic ? 'الدرجات' : 'Exam scores'}</h3>
          {examHistory.length === 0 ? (
            <p className="text-[.74rem] text-fg-muted m-0">{isArabic ? 'لا توجد درجات بعد' : 'No exam scores yet'}</p>
          ) : (
            <div className="grid gap-1.5">
              {examHistory.slice(-6).reverse().map((ex, i) => {
                const max = (ex.max_score_per_section || 0) * Object.keys(ex.section_scores || {}).length
                const pct = max ? Math.round((ex.total_score / max) * 100) : 0
                return (
                  <div key={`${ex.id || 'ex'}-${i}`} className="flex items-center justify-between gap-2 text-[.74rem]">
                    <span className="truncate">{ex.exam_title || 'امتحان'}</span>
                    <span dir="ltr" className={`nk-pill ${pct >= 60 ? 'nk-pill-live' : 'nk-pill-danger'}`}>{ex.total_score} / {max} · {pct}%</span>
                  </div>
                )
              })}
            </div>
          )}
        </section>

        <section className="glass-card p-4 md:col-span-2">
          <h3 className="text-[.85rem] font-extrabold mt-0 mb-3">{isArabic ? 'الملاحظات والنقاط (أحدث 30)' : 'Behavior log (latest 30)'}</h3>
          {loadingLogs ? (
            <p className="text-[.74rem] text-fg-muted m-0">{isArabic ? 'جاري التحميل...' : 'Loading...'}</p>
          ) : behaviorLogs.length === 0 ? (
            <p className="text-[.74rem] text-fg-muted m-0">{isArabic ? 'لا ملاحظات بعد' : 'No notes yet'}</p>
          ) : (
            <div className="grid gap-1.5 max-h-64 overflow-y-auto">
              {behaviorLogs.map((log, i) => (
                <div key={`${log.id || 'log'}-${i}`} className="flex items-center justify-between gap-2 text-[.74rem] border-b border-subtle pb-1.5">
                  <span className="truncate">{log.note}</span>
                  <span className="flex items-center gap-2 shrink-0">
                    <small className="text-fg-subtle">{log.created_at ? new Date(log.created_at).toLocaleDateString('ar-EG-u-nu-latn', { day: 'numeric', month: 'short' }) : ''}</small>
                    <span className={`nk-pill ${(log.points_delta || 0) > 0 ? 'nk-pill-live' : (log.points_delta || 0) < 0 ? 'nk-pill-danger' : 'nk-pill-neutral'}`}>
                      {(log.points_delta || 0) > 0 ? `+${log.points_delta}` : log.points_delta || 0}
                    </span>
                  </span>
                </div>
              ))}
            </div>
          )}
        </section>
      </div>

      {/* Identity editing + QR card — viewing context stays primary here;
          attendance/grade mutations remain in the Session Workspace (spec 9). */}
      <StudentModal
        open={editOpen}
        student={student}
        groups={ws.groups}
        groupMeta={ws.groupMeta}
        students={ws.students}
        multiGroup={ws.multiGroupEnabled}
        onClose={() => setEditOpen(false)}
        onSave={async (form) => {
          const result = await ws.saveStudent(form, student)
          if (result?.ok) setEditOpen(false)
        }}
      />
      <StudentQRModal
        open={qrOpen}
        student={student}
        template={ws.settings?.qr_message_template || ''}
        onClose={() => setQrOpen(false)}
        showToast={ws.showToast}
      />
    </div>
  )
}
