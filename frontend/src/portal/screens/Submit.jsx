/**
 * Screen 3 — Submit («تسليم واجب») per Appendix A §4.3.
 *
 * DATA-LAYER NOTE (documented deviation): the approved render draws an image
 * upload area, but the homework data layer has no image storage — tasks are
 * interactive quizzes submitted once via submit_homework_task_answers
 * (migration 058, answers jsonb only). Adding an upload bucket/RPC is a
 * data-layer change the spec forbids. So the §4.3 chrome is built exactly
 * (top bar, panel, note box, block submit button with the same disabled
 * rule, footnote, success state) and the dashed upload area is replaced by
 * the actual submission mechanism: the task's أ/ب/ج/د questions, styled with
 * the new tokens. Reported in the handover.
 */
import { useState } from 'react'
import { SubBar, Btn, Ltr } from '../ui'
import { IconCheck } from '../icons'
import { formatDay } from '../format'

const LETTERS = ['أ', 'ب', 'ج', 'د', 'هـ', 'و']

export default function Submit({ portal, task, actions }) {
  const [answers, setAnswers] = useState({})
  const [note, setNote] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')

  const questions = Array.isArray(task?.questions) ? task.questions : []
  const answeredCount = questions.filter((_, i) => answers[i] != null).length
  const canSubmit = questions.length === 0 || answeredCount === questions.length
  const alreadyDone = task?.submission || task?.done

  const submit = async () => {
    if (busy || !canSubmit) return
    setBusy(true)
    setError('')
    try {
      await actions.submitTask(task, questions.map((_, i) => (answers[i] != null ? answers[i] : null)))
    } catch {
      setError('تعذر التسليم — تأكد من الإنترنت وحاول تاني.')
    } finally {
      setBusy(false)
    }
  }

  if (alreadyDone) {
    const graded = task.submission && Number.isFinite(Number(task.submission.score))
    return (
      <>
        <SubBar title="تسليم واجب" onBack={() => actions.go('homework')} />
        <div className="nk-wrap nk-fadein">
          <div className="nk-success">
            <div className="nk-checkcircle"><IconCheck size={22} /></div>
            <h2>اتسلّم الواجب</h2>
            {graded && (
              <p>
                نتيجتك: <Ltr>{Number(task.submission.score)} / {Number(task.submission.max_score)}</Ltr>
              </p>
            )}
            <p>المدرس هيصححه وهتلاقي النتيجة في صفحة النتائج.</p>
            <Btn variant="ghost" onClick={() => actions.go('homework')}>رجوع للواجبات</Btn>
          </div>
        </div>
      </>
    )
  }

  return (
    <>
      <SubBar title="تسليم واجب" onBack={() => actions.go('homework')} />
      <div className="nk-wrap nk-fadein" style={{ paddingTop: 4 }}>
        <div className="nk-panel">
          <p className="nk-panel-title">{task?.title || 'واجب'}</p>
          <p className="nk-panel-meta">
            {[task?.due_date ? `مستحق ${formatDay(task.due_date)}` : null, portal?.teacherName].filter(Boolean).join(' · ')}
          </p>
        </div>

        <div className="nk-notebox">
          اقرأ كل سؤال واختار الإجابة اللي تعتقد إنها صح. التسليم مرة واحدة بس —
          بعد التسليم ماتقدرش تعدّل إجاباتك. لو عندك مشكلة، كلّم المدرس قبل الموعد.
        </div>

        {questions.length === 0 ? (
          // Legacy non-quiz task: confirm-and-mark (mark_homework_done RPC).
          <>
            <p className="nk-footnote" style={{ marginTop: 16 }}>
              الواجب ده تسليم تحديد — دوس التسليم وهيتسجل إنك سلّمته.
            </p>
            <Btn block variant="primary" style={{ marginTop: 16 }} disabled={busy} onClick={submit}>
              {busy ? 'جاري التسليم…' : 'تسليم الواجب'}
            </Btn>
          </>
        ) : (
          <>
            {questions.map((q, qi) => (
              <div className="nk-qcard" key={qi}>
                <p className="nk-qtext">
                  {qi + 1}. {q.text || 'سؤال'} <span style={{ fontSize: 11, color: 'var(--nk-faint)', fontWeight: 400 }}>({Number(q.marks) || 1} درجة)</span>
                </p>
                {(q.choices || []).map((c, ci) => {
                  const picked = answers[qi] === ci
                  return (
                    <button
                      key={ci}
                      type="button"
                      className={`nk-choice ${picked ? 'nk-picked' : ''}`}
                      onClick={() => setAnswers((prev) => ({ ...prev, [qi]: ci }))}
                    >
                      <span className="nk-choice-letter">{LETTERS[ci] || ci + 1}</span>
                      <span style={{ flex: 1 }}>{String(c)}</span>
                    </button>
                  )
                })}
              </div>
            ))}

            <label className="nk-fieldlabel" htmlFor="nk-submit-note" style={{ display: 'block' }}>ملاحظة للمدرس (اختياري)</label>
            <input
              id="nk-submit-note"
              className="nk-input"
              value={note}
              onChange={(e) => setNote(e.target.value)}
              placeholder="مثال: حلّيت السؤال الرابع بطريقة تانية"
            />

            <Btn block variant="primary" style={{ marginTop: 16 }} disabled={!canSubmit || busy} onClick={submit}>
              {busy ? 'جاري التسليم…' : `تسليم الواجب${questions.length ? ` (${answeredCount}/${questions.length})` : ''}`}
            </Btn>
            {!canSubmit && <p className="nk-footnote">جاوب على كل الأسئلة الأول.</p>}
            <p className="nk-footnote">هيوصلك إشعار أول ما المدرس يصحح الواجب</p>
          </>
        )}

        {error && <p className="nk-footnote" style={{ color: 'var(--nk-danger)' }}>{error}</p>}
      </div>
    </>
  )
}
