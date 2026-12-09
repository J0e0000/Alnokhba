/**
 * PortalApp — the new-design shell around the (unchanged) portal data layer.
 * Owns: screen routing (internal state — URL routes untouched), sheets,
 * toast, desktop detection (≥1024), loading skeletons (§5), invalid-link
 * and blocked-access screens.
 */
import { useEffect, useState, useCallback } from 'react'
import './portal.css'
import { TopBar, BottomNav, Rail } from './ui'
import Home from './screens/Home'
import Homework from './screens/Homework'
import Submit from './screens/Submit'
import Results from './screens/Results'
import Sessions from './screens/Sessions'
import Notifications from './screens/Notifications'
import { QRSheet, SessionSheet, PaymentsSheet } from './sheets'

export default function PortalApp({
  state,            // loading | ready | not_found | error
  portal,           // portal payload (unchanged shape) + refreshedAt
  errorMsg = '',
  refreshError = false,
  // handlers forwarded from PublicQRPage (the unchanged data layer)
  onEnablePush, pushEnabled, pushMessage, pushDismissed, onDismissQuiet,
  onMarkNotificationRead, onMarkAllNotificationsRead,
  onMarkHomeworkDone, onSubmitQuiz,
  onStartOnlineExam, oeHighlightId,
  onDownloadReport, downloadingReport,
  // QR sheet plumbing (existing lazy QR generation)
  onOpenQR, qrDataUrl, linkCopied, onCopyLink, onShareLink, onDownloadQR,
  brandingLogoUrl,
}) {
  const [screen, setScreen] = useState('home')
  const [submitTask, setSubmitTask] = useState(null)
  const [sheet, setSheet] = useState(null) // { kind: 'qr' | 'session' | 'payments', session? }
  const [toast, setToast] = useState('')
  const [desktop, setDesktop] = useState(() => typeof window !== 'undefined' && window.matchMedia('(min-width: 1024px)').matches)

  useEffect(() => {
    const mq = window.matchMedia('(min-width: 1024px)')
    const onChange = (e) => setDesktop(e.matches)
    mq.addEventListener('change', onChange)
    return () => mq.removeEventListener('change', onChange)
  }, [])

  const showToast = useCallback((msg) => {
    setToast(msg)
    window.setTimeout(() => setToast((cur) => (cur === msg ? '' : cur)), 3000)
  }, [])

  const go = useCallback((key) => {
    setScreen(key)
    setSubmitTask(null)
    try { window.scrollTo({ top: 0 }) } catch { window.scrollTo(0, 0) }
  }, [])

  const openSubmit = useCallback((task) => {
    setSubmitTask(task)
    setScreen('submit')
    try { window.scrollTo({ top: 0 }) } catch { window.scrollTo(0, 0) }
  }, [])

  // §6.6 — after a successful submission the row moves to «اتسلّم» and a 3s
  // toast appears; no page reload.
  const submitTaskHandler = useCallback(async (task, answers) => {
    if (Array.isArray(task?.questions) && task.questions.length > 0) {
      const result = await onSubmitQuiz(task, answers)
      showToast('اتسلّم الواجب')
      return result
    }
    await onMarkHomeworkDone(task.id)
    showToast('اتسلّم الواجب')
    return null
  }, [onSubmitQuiz, onMarkHomeworkDone, showToast])

  const openNotification = useCallback((n) => {
    if (!n.is_read) onMarkNotificationRead(n.id)
    if (n.deep_link && n.deep_link.startsWith('http')) window.open(n.deep_link, '_blank', 'noopener')
  }, [onMarkNotificationRead])

  if (state === 'loading') return <LoadingScreen desktop={desktop} />
  if (state === 'not_found') return <InvalidLinkScreen />
  if (state === 'error') return <InvalidLinkScreen error errorMsg={errorMsg} />

  if (!portal) return <LoadingScreen desktop={desktop} />

  const unread = Number(portal.unreadNotificationCount || 0)

  const actions = {
    go,
    openSubmit,
    submitTask: submitTaskHandler,
    openQR: () => { onOpenQR(); setSheet({ kind: 'qr' }) },
    openSessionSheet: (session) => setSheet({ kind: 'session', session }),
    openPayments: () => setSheet({ kind: 'payments' }),
    enablePush: onEnablePush,
    showQuiet: !pushEnabled && !pushDismissed,
    dismissQuiet: onDismissQuiet,
    pushMessage,
    markAllRead: onMarkAllNotificationsRead,
    openNotification,
    startOnlineExam: onStartOnlineExam,
    oeHighlightId,
    downloadReport: onDownloadReport,
    downloadingReport,
  }

  const errorStrip = refreshError ? 'مش قادرين نحدّث البيانات دلوقتي. بنحاول تاني.' : ''

  const screenEl = (() => {
    switch (screen) {
      case 'homework': return <Homework portal={portal} actions={actions} />
      case 'submit': return <Submit portal={portal} task={submitTask || {}} actions={actions} />
      case 'results': return <Results portal={portal} actions={actions} />
      case 'sessions': return <Sessions portal={portal} actions={actions} />
      case 'notifications': return <Notifications portal={portal} actions={actions} />
      default: return <Home portal={portal} desktop={desktop} actions={actions} />
    }
  })()

  if (desktop) {
    // §4.6 — rail + main; no top bar, no bottom nav.
    return (
      <div className="nk-portal nk-desktop">
        <div className="nk-shell">
          <Rail
            logoUrl={brandingLogoUrl}
            student={portal.student}
            screen={screen}
            onGo={go}
            unread={unread}
            onBell={() => go('notifications')}
          />
          <main className="nk-main">
            {errorStrip && <div className="nk-errorstrip" role="alert" style={{ marginBottom: 12 }}>{errorStrip}</div>}
            <div className="nk-main-inner">{screenEl}</div>
          </main>
        </div>
        {sheet?.kind === 'qr' && (
          <QRSheet portal={portal} qrDataUrl={qrDataUrl} linkCopied={linkCopied} onCopy={onCopyLink} onShare={onShareLink} onDownload={onDownloadQR} onClose={() => setSheet(null)} />
        )}
        {sheet?.kind === 'session' && <SessionSheet session={sheet.session} onClose={() => setSheet(null)} />}
        {sheet?.kind === 'payments' && <PaymentsSheet portal={portal} onClose={() => setSheet(null)} />}
        {toast && <div className="nk-toast"><span>{toast}</span></div>}
      </div>
    )
  }

  // ── Mobile/tablet (the design) ──
  return (
    <div className="nk-portal">
      {screen === 'home' ? (
        <TopBar logoUrl={brandingLogoUrl} unread={unread} onBell={() => go('notifications')} error={errorStrip} />
      ) : null}
      {/* §4.3 — submit is a task screen: no bottom nav there. */}
      {screen !== 'submit' && <BottomNav screen={screen} onGo={go} />}
      {screenEl}
      {sheet?.kind === 'qr' && (
        <QRSheet portal={portal} qrDataUrl={qrDataUrl} linkCopied={linkCopied} onCopy={onCopyLink} onShare={onShareLink} onDownload={onDownloadQR} onClose={() => setSheet(null)} />
      )}
      {sheet?.kind === 'session' && <SessionSheet session={sheet.session} onClose={() => setSheet(null)} />}
      {sheet?.kind === 'payments' && <PaymentsSheet portal={portal} onClose={() => setSheet(null)} />}
      {toast && <div className="nk-toast"><span>{toast}</span></div>}
    </div>
  )
}

/** §5 loading — skeletons in place, never «جاري التحميل». */
function LoadingScreen({ desktop }) {
  if (desktop) {
    return (
      <div className="nk-portal nk-desktop nk-fadein">
        <div className="nk-shell">
          <div className="nk-rail">
            <div className="nk-railbrand"><div className="nk-skel" style={{ width: 34, height: 34, borderRadius: 8 }} /><div className="nk-skel" style={{ width: 90, height: 14 }} /></div>
            <div className="nk-skel" style={{ height: 36, marginBottom: 8 }} />
            <div className="nk-skel" style={{ height: 36, marginBottom: 8 }} />
            <div className="nk-skel" style={{ height: 36 }} />
          </div>
          <main className="nk-main">
            <div className="nk-main-inner nk-content-grid">
              <div>
                <div className="nk-greeting"><div className="nk-skel" style={{ width: 180, height: 24 }} /><div className="nk-skel" style={{ width: 240, height: 12, marginTop: 8 }} /></div>
                <div className="nk-skel-daycard" style={{ marginTop: 8 }}><div className="nk-skel" style={{ width: '40%', height: 12 }} /><div className="nk-skel" style={{ width: '70%', height: 18, marginTop: 10 }} /></div>
              </div>
              <div className="nk-skel" style={{ height: 220 }} />
            </div>
          </main>
        </div>
      </div>
    )
  }
  return (
    <div className="nk-portal nk-fadein">
      <div className="nk-topbar">
        <div className="nk-brand">
          <div className="nk-skel" style={{ width: 28, height: 28, borderRadius: 8 }} />
          <div className="nk-skel" style={{ width: 84, height: 12 }} />
        </div>
        <span className="nk-spacer" />
        <div className="nk-skel" style={{ width: 36, height: 36, borderRadius: 11 }} />
      </div>
      <div className="nk-wrap">
        <div className="nk-greeting">
          <div className="nk-skel" style={{ width: 170, height: 24 }} />
          <div className="nk-skel" style={{ width: 230, height: 12, marginTop: 8 }} />
        </div>
        <div className="nk-skel-daycard" style={{ marginTop: 4 }}>
          <div className="nk-skel" style={{ width: '45%', height: 12 }} />
          <div className="nk-skel" style={{ width: '75%', height: 18, marginTop: 12 }} />
        </div>
        <div className="nk-statstrip" style={{ marginTop: 14 }}>
          {[0, 1, 2].map((i) => (
            <div className="nk-statcell" key={i}><div className="nk-skel" style={{ width: 44, height: 16, margin: '0 auto' }} /><div className="nk-skel" style={{ width: 52, height: 9, margin: '6px auto 0' }} /></div>
          ))}
        </div>
        <div className="nk-skel" style={{ height: 56, marginTop: 22 }} />
        <div className="nk-skel" style={{ height: 56, marginTop: 10 }} />
      </div>
    </div>
  )
}

/** §5 invalid/revoked link — centred card, no nav. */
function InvalidLinkScreen({ error, errorMsg }) {
  return (
    <div className="nk-portal nk-fadein">
      <div className="nk-wrap">
        <div className="nk-invalid-card" style={{ marginTop: '18vh' }}>
          <h2>{error ? 'حدث خطأ' : 'الرابط غير متاح'}</h2>
          <p>{errorMsg || 'الرابط ده مش صالح أو اتلغى. كلّم المدرس يبعتلك رابط جديد.'}</p>
        </div>
        <p className="nk-footer">بوابة النخبة</p>
      </div>
    </div>
  )
}
