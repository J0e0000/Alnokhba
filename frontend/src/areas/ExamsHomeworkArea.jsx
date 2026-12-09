import { useMemo, useState } from 'react'
import { useWorkspace } from '../store/WorkspaceStore'
import { useUI } from '../shell/UIContext'
import { studentInGroup } from '../lib/helpers'
import Icon from '../components/icons'

// Part 5 (IA simplification): الامتحانات + الواجبات live in ONE tab —
// «الاختبارات والواجبات». One combined list, a type filter
// (الكل / الاختبارات / الواجبات) and ONE create button that asks for the
// type. Every existing open flow (openExam / openTask) and grade surface
// keeps working unchanged; no data moved.
const FILTERS = [
  ['all', 'الكل', 'All'],
  ['exams', 'الاختبارات', 'Exams'],
  ['hw', 'الواجبات', 'Homework'],
]

export default function ExamsHomeworkArea() {
  const ws = useWorkspace()
  const ui = useUI()
  const { isArabic } = ws
  const [filter, setFilter] = useState('all')
  const [createOpen, setCreateOpen] = useState(false)

  const exams = ws.standaloneExams || []
  const examScores = ws.standaloneExamScores || []
  const tasks = ws.homeworkTasks || []
  const subs = ws.homeworkSubmissions || []

  const examStats = useMemo(() => {
    const m = {}
    exams.forEach((e) => {
      m[e.id] = examScores.filter((r) => r.exam_id === e.id).length
    })
    return m
  }, [exams, examScores])

  const perTask = useMemo(() => {
    const m = {}
    tasks.forEach((t) => {
      const rows = subs.filter((s) => s.task_id === t.id)
      const pool = t.group_name ? ws.students.filter((s) => studentInGroup(s, t.group_name)) : ws.students
      m[t.id] = { solved: rows.length, pool: pool.length }
    })
    return m
  }, [tasks, subs, ws.students])

  const rows = useMemo(() => {
    const examRows = exams.map((e) => ({
      kind: 'exam',
      id: e.id,
      title: e.title,
      group: e.group_name,
      date: e.exam_date || e.created_at || '',
      stamp: new Date(e.created_at || e.exam_date || 0).getTime() || 0,
      published: e.status !== 'closed',
    }))
    const hwRows = tasks.map((t) => ({
      kind: 'hw',
      id: t.id,
      title: t.title,
      group: t.group_name,
      date: t.due_date || t.created_at || '',
      stamp: new Date(t.created_at || 0).getTime() || 0,
      published: t.status === 'published',
    }))
    const all = [...examRows, ...hwRows].sort((a, b) => b.stamp - a.stamp)
    if (filter === 'all') return all
    return all.filter((r) => (filter === 'exams' ? r.kind === 'exam' : r.kind === 'hw'))
  }, [exams, tasks, filter])

  const counts = useMemo(() => ({
    all: exams.length + tasks.length,
    exams: exams.length,
    hw: tasks.length,
  }), [exams, tasks])

  return (
    <div className="nk-area px-3 sm:px-4 pt-3 pb-8 max-w-[880px] mx-auto">
      {/* ── header: ONE create button that asks for the type ── */}
      <div className="glass-card p-4 mb-4" data-tour="ehw-top">
        <div className="flex items-center gap-3 flex-wrap">
          <div className="min-w-0">
            <h2 className="text-[1.05rem] font-black m-0">{isArabic ? 'الاختبارات والواجبات' : 'Exams & Homework'}</h2>
            <p className="text-[.74rem] text-fg-muted mt-1 mb-0">
              {isArabic
                ? 'قائمة واحدة: امتحانات مستقلة وواجبات تفاعلية — فلتر بالنوع وإنشاء واحد يسألك النوع.'
                : 'One list: standalone exams and interactive homework — filter by type, one create button asks what to make.'}
            </p>
          </div>
          <button
            className="btn-navy rounded-xl px-4 py-2.5 text-[.78rem] font-extrabold cursor-pointer border-0 ms-auto shrink-0"
            onClick={() => setCreateOpen(true)}
            data-tour="ehw-new"
          >
            + {isArabic ? 'إنشاء جديد' : 'Create new'}
          </button>
        </div>

        {/* ── type filter ── */}
        <div className="flex gap-1.5 mt-3 flex-wrap">
          {FILTERS.map(([k, ar, en]) => (
            <button
              key={k}
              className={`rounded-full px-3.5 py-1.5 text-[.72rem] font-extrabold cursor-pointer border transition ${filter === k ? 'btn-navy border-0' : 'btn-ghost'}`}
              onClick={() => setFilter(k)}
              aria-pressed={filter === k}
            >
              {isArabic ? ar : en}
              <span className="opacity-70 ms-1.5 nk-num">{counts[k]}</span>
            </button>
          ))}
        </div>
      </div>

      {/* ── the ONE combined list ── */}
      <div className="grid gap-2" data-tour="ehw-list">
        {rows.map((r) => {
          const isExam = r.kind === 'exam'
          const graded = isExam ? (examStats[r.id] || 0) : (perTask[r.id]?.solved || 0)
          const pool = isExam
            ? (r.group ? ws.students.filter((s) => studentInGroup(s, r.group)).length : ws.students.length)
            : (perTask[r.id]?.pool || 0)
          return (
            <button
              key={`${r.kind}-${r.id}`}
              className="nk-row text-start w-full cursor-pointer"
              style={{ border: '1px solid var(--surface-border)', background: 'var(--surface-container)' }}
              onClick={() => (isExam ? ui.openExam({ examId: r.id }) : ui.openTask({ taskId: r.id }))}
              aria-label={`${isArabic ? 'فتح' : 'Open'} ${r.title}`}
            >
              <span className="nk-session-icon" aria-hidden="true">
                <Icon name={isExam ? 'pencil' : 'book'} size={16} />
              </span>
              <span className="min-w-0">
                <b className="truncate block text-[.88rem]">{r.title}</b>
                <small className="block text-[.7rem] text-fg-muted mt-0.5 truncate">
                  {[
                    isExam ? (isArabic ? 'اختبار' : 'Exam') : (isArabic ? 'واجب' : 'Homework'),
                    r.group || (isArabic ? 'كل الطلاب' : 'All students'),
                    r.date || '',
                  ].filter(Boolean).join(' · ')}
                </small>
              </span>
              <span className="flex items-center gap-2 shrink-0">
                <span className="nk-pill nk-pill-neutral !text-[.66rem]">{graded}/{pool} {isExam ? (isArabic ? 'رصدوا' : 'graded') : (isArabic ? 'سلّموا' : 'in')}</span>
                <span className={`nk-pill !text-[.66rem] ${r.published ? 'nk-pill-live' : 'nk-pill-done'}`}>
                  {r.published ? `● ${isArabic ? 'مفتوح' : 'Open'}` : `✓ ${isArabic ? 'مغلق' : 'Closed'}`}
                </span>
              </span>
            </button>
          )
        })}
        {rows.length === 0 && (
          <div className="text-center py-10">
            <p className="text-sm text-fg-muted mb-1">
              {filter === 'all'
                ? (isArabic ? 'مفيش اختبارات ولا واجبات بعد.' : 'No exams or homework yet.')
                : filter === 'exams'
                  ? (isArabic ? 'مفيش اختبارات مستقلة بعد.' : 'No standalone exams yet.')
                  : (isArabic ? 'مفيش واجبات بعد.' : 'No homework yet.')}
            </p>
            <button className="btn-navy rounded-xl px-4 py-2.5 text-[.78rem] font-extrabold cursor-pointer border-0 mt-2" onClick={() => setCreateOpen(true)}>
              + {isArabic ? 'ابدأ بإنشاء أول واحد' : 'Create the first one'}
            </button>
          </div>
        )}
      </div>

      {/* ── create chooser: ONE button, asks for the type ── */}
      {createOpen && (
        <div className="fixed inset-0 z-50 grid place-items-center p-4" style={{ background: 'rgba(11,31,58,.45)', backdropFilter: 'blur(2px)' }} onClick={() => setCreateOpen(false)}>
          <div className="glass-card p-5 w-full max-w-[380px]" onClick={(e) => e.stopPropagation()} role="dialog" aria-modal="true" aria-label={isArabic ? 'اختار نوع الإنشاء' : 'Choose what to create'}>
            <h3 className="text-[.95rem] font-black m-0 mb-1">{isArabic ? 'هتنشئ إيه؟' : 'What are you creating?'}</h3>
            <p className="text-[.72rem] text-fg-muted mt-0 mb-4">
              {isArabic ? 'الامتحان المستقل بيحسب درجاته بنفسه، والواجب بيفتح البناء بالأسئلة.' : 'A standalone exam manages its own grades; homework opens the question builder.'}
            </p>
            <div className="grid gap-2">
              <button
                className="nk-row text-start w-full cursor-pointer"
                style={{ borderColor: 'var(--brand-gold)' }}
                onClick={() => { setCreateOpen(false); ui.openExam({ examId: 'new' }) }}
              >
                <span className="nk-session-icon" aria-hidden="true"><Icon name="pencil" size={16} /></span>
                <span className="min-w-0">
                  <b className="block text-[.86rem]">{isArabic ? 'اختبار مستقل' : 'Standalone exam'}</b>
                  <small className="block text-[.68rem] text-fg-muted">{isArabic ? 'أقسام وتقديرات ودرجة نهائية تحكم فيها بالكامل' : 'Sections, grades and a final score you fully control'}</small>
                </span>
              </button>
              <button
                className="nk-row text-start w-full cursor-pointer"
                onClick={() => { setCreateOpen(false); ui.openTask({ taskId: 'new' }) }}
              >
                <span className="nk-session-icon" aria-hidden="true"><Icon name="book" size={16} /></span>
                <span className="min-w-0">
                  <b className="block text-[.86rem]">{isArabic ? 'واجب جديد' : 'New homework'}</b>
                  <small className="block text-[.68rem] text-fg-muted">{isArabic ? 'اختيارات أو صح وغلط — التصحيح تلقائي على السيرفر' : 'MCQs or true/false — auto-graded on the server'}</small>
                </span>
              </button>
              <button className="btn-ghost rounded-xl px-4 py-2 text-[.74rem] font-extrabold cursor-pointer mt-1" onClick={() => setCreateOpen(false)}>
                {isArabic ? 'إلغاء' : 'Cancel'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  )
}
