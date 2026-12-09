/**
 * Screen 2 — Homework («الواجبات») per Appendix A §4.2.
 * Groups: فات موعده (danger dot) / النهاردة (gold dot) / الأسبوع ده (faint dot)
 * / اتسلّم (faint dot). Only open rows carry a «سلّم» action.
 */
import { SubBar, Row, Btn, Tag, Ltr, Footer } from '../ui'
import { groupHomework } from '../derive'
import { formatDay, formatRemaining } from '../format'

export default function Homework({ portal, actions }) {
  const groups = groupHomework(portal.homework)
  const openCount = groups.overdue.length + groups.today.length + groups.upcoming.length
  const doneCount = groups.done.length

  const summary = openCount === 0 && doneCount === 0
    ? 'مفيش واجبات عندك دلوقتي.'
    : openCount === 0
      ? `اتسلّم${doneCount === 1 ? ' واجب واحد' : doneCount === 2 ? ' واجبين' : ` ${doneCount} واجبات`}.`
      : `عندك ${plural(openCount)} لسه ما اتسلّموش${doneCount ? `، و${doneCount === 1 ? 'واحد اتسلّم' : doneCount === 2 ? 'اتنين اتسلّموا' : `${doneCount} اتسلّموا`}` : ''}.`

  // Tasks carry a due date without a time and no subject column — the meta
  // is «مستحق {date}» / «كان مستحق {date}» per what the payload has.
  const rowMeta = (h, prefix) => (prefix && h.due_date ? `${prefix} ${formatDay(h.due_date)}` : prefix || '')

  return (
    <>
      <SubBar title="الواجبات" onBack={() => actions.go('home')} />
      <div className="nk-wrap nk-fadein">
        <p className="nk-row-meta" style={{ margin: '2px 0 0' }}>{summary}</p>

        {openCount === 0 && doneCount === 0 && <p className="nk-emptyline">مفيش واجبات عندك دلوقتي.</p>}

        {groups.overdue.length > 0 && (
          <Group dot="var(--nk-danger)" label={`فات موعده · ${groups.overdue.length}`}>
            {groups.overdue.map((h) => (
              <TaskRow key={h.id} h={h} tag={<Tag kind="late">فات موعده</Tag>} actions={actions} meta={rowMeta(h, 'كان مستحق')} />
            ))}
          </Group>
        )}

        {groups.today.length > 0 && (
          <Group dot="var(--nk-gold)" label={`النهاردة · ${groups.today.length}`}>
            {groups.today.map((h) => (
              <TaskRow key={h.id} h={h} tag={<Tag kind="due">{formatRemaining(h.due_date)}</Tag>} actions={actions} meta={rowMeta(h, 'مستحق')} primary />
            ))}
          </Group>
        )}

        {groups.upcoming.length > 0 && (
          <Group dot="var(--nk-faint)" label={`الأسبوع ده · ${groups.upcoming.length}`}>
            {groups.upcoming.map((h) => (
              <TaskRow key={h.id} h={h} tag={<Tag kind="soon">لسه</Tag>} actions={actions} meta={h.due_date ? `مستحق ${formatDay(h.due_date)}` : undefined} />
            ))}
          </Group>
        )}

        {groups.done.length > 0 && (
          <Group dot="var(--nk-faint)" label={`اتسلّم · ${groups.done.length}`}>
            {groups.done.map((h) => {
              const graded = h.submission && Number.isFinite(Number(h.submission.score))
              return (
                <TaskRow
                  key={h.id}
                  h={h}
                  tag={graded ? <Tag kind="done"><Ltr>{Number(h.submission.score)} / {Number(h.submission.max_score)}</Ltr></Tag> : <Tag kind="done">اتسلّم</Tag>}
                  actions={actions}
                  meta={h.submission?.submitted_at ? `سلّمته ${formatDay(h.submission.submitted_at)}${graded ? ' · اتصحح' : ''}` : undefined}
                />
              )
            })}
          </Group>
        )}

        <Footer refreshedAt={portal.refreshedAt} />
      </div>
    </>
  )
}

function Group({ dot, label, children }) {
  return (
    <>
      <div className="nk-group-label">
        <span className="nk-group-dot" style={{ background: dot }} />
        {label}
      </div>
      <div className="nk-list nk-fadein">{children}</div>
    </>
  )
}

function TaskRow({ h, tag, actions, meta, primary }) {
  const open = !h.done && !h.submission
  // Legacy non-quiz tasks: «سلّم» marks them done directly (existing
  // mark_homework_done RPC). Quiz tasks open the submit screen (058 RPC).
  const action = open ? (
    <Btn variant={primary ? 'primary' : 'ghost'} onClick={() => actions.openSubmit(h)}>
      سلّم
    </Btn>
  ) : null
  return (
    <Row
      title={h.title}
      meta={meta}
      tag={tag}
      action={action}
      onClick={open ? () => actions.openSubmit(h) : undefined}
    />
  )
}

function plural(n) {
  if (n === 1) return 'واجب واحد'
  if (n === 2) return 'واجبين'
  return `${n} واجبات`
}
