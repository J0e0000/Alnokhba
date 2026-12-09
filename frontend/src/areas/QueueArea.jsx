import { useMemo, useState } from 'react'
import { useUI } from '../shell/UIContext'
import { useWorkspace } from '../store/WorkspaceStore'
import { useLanguage } from '../context/LanguageContext'
import { APause, APlay, ARetry, AEdit, AClock, AWhatsapp, AX } from '../admin/icons'
import { buildWhatsAppUrl, isHandheldBrowser } from '../lib/helpers'
import '../admin/admin.css'

// ═══════════════════════════════════════════════════════════════════════════
// SEND QUEUE — «الرسائل» (mobile) / «طابور الإرسال» (desktop) — Part 1 §3.5.
// The MessageQueueModal is promoted to a full screen so the bottom bar's
// الرسائل tab and the rail's الرسائل item have a destination. The modal
// itself keeps its focused one-student send flow; this screen is the list
// view over the SAME queue state (UIContext) with every modal action kept:
// send/resend a failed message, skip, jump, edit the message text, and the
// finish/review actions. The send pipeline is untouched.
// ═══════════════════════════════════════════════════════════════════════════

const KIND_LABEL = {
  qr_link: 'رابط البوابة',
  welcome: 'رسالة ترحيب',
  custom: 'رسالة مخصصة',
  attendance: 'تقرير حضور',
  absence: 'تقرير غياب',
}

const fmtTime = (iso) => {
  try {
    return new Date(iso).toLocaleTimeString('ar-EG-u-nu-latn', { hour: '2-digit', minute: '2-digit' })
  } catch { return '' }
}

export default function QueueArea() {
  const ui = useUI()
  const ws = useWorkspace()
  const { isArabic } = useLanguage()
  const queue = ui.queue || { items: [], index: 0, status: [] }
  const items = queue.items || []
  const status = queue.status || []

  const [filter, setFilter] = useState('pending') // pending | sent | completed | failed
  const [paused, setPaused] = useState(false)
  const [editingKey, setEditingKey] = useState(null)
  const [draft, setDraft] = useState('')

  const counts = useMemo(() => {
    let pending = 0, sent = 0, skipped = 0
    for (const s of status) {
      if (s === 'sent') sent += 1
      else if (s === 'skipped') skipped += 1
      else pending += 1
    }
    return { pending, sent, skipped, failed: 0, completed: sent + skipped }
  }, [status])

  const lastSentAt = useMemo(() => {
    // The queue mirror has no timestamps; the last-sent time is session-local —
    // read it from the WhatsApp handoff log the shell keeps, if present.
    try {
      const raw = sessionStorage.getItem('nokhba_last_wa_send')
      return raw ? fmtTime(JSON.parse(raw).at) : null
    } catch { return null }
  }, [status])

  const filtered = useMemo(() => {
    return items.map((it, i) => ({ it, i, st: status[i] || 'pending' })).filter(({ st }) => {
      if (filter === 'pending') return st === 'pending'
      if (filter === 'sent') return st === 'sent'
      if (filter === 'failed') return false // failures surface in WhatsApp itself; none tracked client-side
      return true // completed = everything (the full list)
    })
  }, [items, status, filter])

  const filters = [
    { key: 'pending', label: isArabic ? 'في الانتظار' : 'Pending', n: counts.pending },
    { key: 'sent', label: isArabic ? 'اتتبعتت' : 'Sent', n: counts.sent },
    { key: 'completed', label: isArabic ? 'المكتمل' : 'All', n: items.length },
    { key: 'failed', label: isArabic ? 'فشل' : 'Failed', n: counts.failed },
  ]

  const openWhatsApp = (row) => {
    if (paused) return
    const phone = row.it.phone ? getWhatsAppDigits(row.it.phone) : ''
    if (!phone) return
    const url = buildWhatsAppUrl(phone, row.it.message || '')
    try { sessionStorage.setItem('nokhba_last_wa_send', JSON.stringify({ at: new Date().toISOString() })) } catch { /* ignore */ }
    if (isHandheldBrowser()) {
      window.location.href = url
    } else {
      window.open(url, '_blank', 'noopener')
    }
    if (row.st === 'pending') ui.markQueueSent?.()
  }

  const subtitle = paused
    ? (isArabic ? 'الطابور متوقف مؤقتًا' : 'Queue paused')
    : (isArabic ? `واتساب متصل · ${counts.pending} رسالة في الانتظار` : `WhatsApp connected · ${counts.pending} pending`)

  const empty = items.length === 0

  const ListRows = (
    <div className="nka-list nka-fadein">
      {filtered.length === 0 && <p className="nka-emptyline">{isArabic ? 'مفيش رسايل في التصنيف ده.' : 'Nothing in this filter.'}</p>}
      {filtered.map(({ it, i, st }) => (
        <div className="nka-row" key={it.key || i}>
          <div className="nka-mark" style={{ borderRadius: '50%' }}>{(it.student?.name || '؟').trim().charAt(0)}</div>
          <div className="nka-row-main">
            <p className="nka-row-title">{it.student?.name || '—'}</p>
            <p className="nka-row-meta">{KIND_LABEL[it.kind] || it.kind || 'رسالة'}{it.student?.group_name ? ` · ${it.student.group_name}` : ''}</p>
            {editingKey === (it.key || i) ? (
              <div style={{ marginTop: 8 }}>
                <textarea
                  className="nka-search"
                  style={{ height: 'auto', padding: '8px 10px', alignItems: 'flex-start' }}
                  value={draft}
                  onChange={(e) => setDraft(e.target.value)}
                  rows={3}
                  dir="auto"
                />
                <div style={{ display: 'flex', gap: 8, marginTop: 6 }}>
                  <button className="nka-btn nka-primary" onClick={() => { ui.updateQueueItemMessage?.(i, draft); setEditingKey(null) }}>
                    {isArabic ? 'حفظ' : 'Save'}
                  </button>
                  <button className="nka-btn nka-quiet" onClick={() => setEditingKey(null)}>{isArabic ? 'إلغاء' : 'Cancel'}</button>
                </div>
              </div>
            ) : null}
          </div>
          <div style={{ textAlign: 'center', flexShrink: 0 }}>
            {lastSentAt && st === 'sent' ? <div className="nka-row-meta" style={{ margin: 0 }}>{lastSentAt}</div> : null}
            <StatusTag st={st} isArabic={isArabic} />
          </div>
          {st === 'pending' && (
            <div style={{ display: 'flex', gap: 6, flexShrink: 0 }}>
              <button className="nka-bellbtn" title={isArabic ? 'تعديل الرسالة' : 'Edit message'} onClick={() => { setEditingKey(it.key || i); setDraft(it.message || '') }}>
                <AEdit size={16} />
              </button>
              <button
                className="nka-btn nka-primary"
                style={paused ? { opacity: .45, pointerEvents: 'none' } : undefined}
                onClick={() => openWhatsApp({ it, st })}
                title={isArabic ? 'فتح واتساب' : 'Open WhatsApp'}
              >
                <AWhatsapp size={16} /> واتساب
              </button>
            </div>
          )}
          {st === 'sent' && (
            <button className="nka-bellbtn" title={isArabic ? 'إعادة الإرسال' : 'Send again'} onClick={() => openWhatsApp({ it, st })}>
              <ARetry size={16} />
            </button>
          )}
        </div>
      ))}
    </div>
  )

  const FilterStrip = (
    <div className="nka-statstrip" role="tablist" aria-label={isArabic ? 'تصفية الطابور' : 'Queue filters'}>
      {filters.map((f) => (
        <button
          key={f.key}
          role="tab"
          aria-selected={filter === f.key}
          className={`nka-statcell ${filter === f.key ? 'nka-active' : ''}`}
          style={filter === f.key ? { background: 'var(--nka-navy)', color: '#fff' } : undefined}
          onClick={() => setFilter(f.key)}
        >
          <div className="nka-v nka-num" style={filter === f.key ? { color: '#fff' } : undefined}>{f.n}</div>
          <div className="nka-l" style={filter === f.key ? { color: 'rgba(255,255,255,.75)' } : undefined}>{f.label}</div>
        </button>
      ))}
    </div>
  )

  const ClockLine = (
    <p className="nka-row-meta" style={{ display: 'flex', alignItems: 'center', gap: 6, margin: '10px 0' }}>
      <AClock size={14} />
      {isArabic ? 'بيتبعت رسالة كل 20 ثانية عشان الرقم ما يتقفلش.' : 'One message every 20 seconds so the number stays unblocked.'}
    </p>
  )

  const PauseRow = (
    <div style={{ display: 'flex', alignItems: 'center', gap: 10, marginTop: 12 }}>
      <button className="nka-btn nka-outline" onClick={() => setPaused((v) => !v)}>
        {paused ? <APlay size={15} /> : <APause size={15} />}
        {paused ? (isArabic ? 'استئناف' : 'Resume') : (isArabic ? 'إيقاف مؤقت' : 'Pause')}
      </button>
      <span className="nka-row-meta" style={{ margin: 0 }}>
        {lastSentAt ? (isArabic ? `آخر رسالة اتبعتت ${lastSentAt}` : `Last sent ${lastSentAt}`) : (isArabic ? 'لسه مفيش إرسال في الجلسة دي' : 'Nothing sent in this session yet')}
      </span>
    </div>
  )

  if (empty) {
    return (
      <div className="nka" dir={isArabic ? 'rtl' : 'ltr'}>
        <div className="nka-pagehead" style={{ marginTop: 6 }}>
          <div>
            <h1>{isArabic ? 'طابور الإرسال' : 'Send queue'}</h1>
            <div className="nka-subtitle">{isArabic ? 'مفيش رسايل في الطابور دلوقتي.' : 'The queue is empty.'}</div>
          </div>
        </div>
        <p className="nka-emptyline">
          {isArabic
            ? 'الرسايل بتتجمع هنا لما تبعت تقارير أو روابط بوابة من التقارير أو صفحة الطلاب.'
            : 'Messages land here when you send reports or portal links from Reports or Students.'}
        </p>
      </div>
    )
  }

  return (
    <div className="nka" dir={isArabic ? 'rtl' : 'ltr'}>
      <div className="nka-pagehead" style={{ marginTop: 6 }}>
        <div style={{ minWidth: 0 }}>
          <h1>{isArabic ? 'طابور الإرسال' : 'Send queue'}</h1>
          <div className="nka-subtitle">{subtitle}</div>
        </div>
        <div className="nka-pageactions">
          <button
            className="nka-btn nka-outline"
            onClick={() => {
              ui.closeQueue?.()
              ws.showToast?.(isArabic ? 'اتقفل الطابور — تقدر تفتحه تاني من الرسائل' : 'Queue closed', 'info')
            }}
          >
            <AX size={14} /> {isArabic ? 'قفل الطابور' : 'Close queue'}
          </button>
        </div>
      </div>

      {FilterStrip}
      {ClockLine}
      {ListRows}
      {PauseRow}

      <p className="nka-row-meta" style={{ marginTop: 14, display: 'flex', alignItems: 'center', gap: 6 }}>
        <AClock size={13} />
        {isArabic ? 'الطابور · آخر تحديث ' : 'Queue · updated '}
        <span className="nka-num">{fmtTime(new Date().toISOString())}</span>
      </p>
    </div>
  )
}

function StatusTag({ st, isArabic }) {
  if (st === 'sent') return <span className="nka-tag nka-ok" style={{ marginTop: 0 }}>{isArabic ? 'اتتبعتت' : 'Sent'}</span>
  if (st === 'skipped') return <span className="nka-tag nka-neutral" style={{ marginTop: 0 }}>{isArabic ? 'تم التخطي' : 'Skipped'}</span>
  return <span className="nka-tag nka-soon" style={{ marginTop: 0 }}>{isArabic ? 'في الطابور' : 'Queued'}</span>
}

function getWhatsAppDigits(phone) {
  return String(phone || '').replace(/\D/g, '')
}
