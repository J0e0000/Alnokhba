import { useMemo, useState } from 'react'
import Icon from './icons'
import { useUI } from '../shell/UIContext'

// ═══════════════════════════════════════════════════════════════════════════
// FEATURE NUDGE BANNER (owner live-review item 14) — a PERIODIC, rotating,
// dismissible banner suggesting ONE feature at a time to the teacher:
// «جربت تبعت إشعار لأولياء الأمور؟», «جربت تسجل الحضور من الموبايل؟» …
//
// Hard rules from the owner:
//   • one feature at a time, ROTATING — each app session suggests the next
//     not-yet-dismissed feature; when the whole cycle is dismissed it
//     restarts after NUDGE_RESET_DAYS, so nudging stays periodic without
//     nagging (one suggestion per session, dismiss hides it immediately);
//   • dismissible — ✕ hides it at once and records the dismissal;
//   • NEVER a modal — a slim banner in the page flow (same slot the
//     subscription banner uses), no overlay, nothing blocks the screen.
// ═══════════════════════════════════════════════════════════════════════════

const STORAGE_KEY = 'nokhba_nudge_state_v1'
const NUDGE_RESET_DAYS = 14
const DAY_MS = 24 * 60 * 60 * 1000

const NUDGES = [
  { key: 'notify-parents', text: 'جربت تبعت إشعار لأولياء الأمور؟', cta: 'الإشعارات', area: 'reports' },
  { key: 'mobile-attendance', text: 'جربت تسجل الحضور من الموبايل؟', cta: 'افتح الحصة', area: 'home' },
  { key: 'qr-cards', text: 'جربت تجهز كروت QR جاهزة للطباعة لطلابك؟', cta: 'كروت QR', area: 'students' },
  { key: 'calls-queue', text: 'جربت قائمة الاتصال — رتب مكالمات اليوم في مكان واحد؟', cta: 'الاتصالات', area: 'calls' },
  { key: 'portal-links', text: 'جربت تبعت روابط بوابة الطالب لأولياء الأمور؟', cta: 'روابط البوابة', area: 'reports' },
]

function readState() {
  try {
    const raw = JSON.parse(localStorage.getItem(STORAGE_KEY) || 'null')
    if (raw && typeof raw === 'object' && raw.dismissed && typeof raw.dismissed === 'object') return raw
  } catch { /* private mode / corrupt */ }
  return { dismissed: {} }
}

function writeState(state) {
  try { localStorage.setItem(STORAGE_KEY, JSON.stringify(state)) } catch { /* private mode */ }
}

export default function FeatureNudgeBanner() {
  const ui = useUI()
  const [state] = useState(readState)
  // Dismissal hides the banner for the REST OF THE SESSION — one suggestion
  // per open; the recorded dismissal drives the rotation on the next open.
  const [hiddenThisSession, setHiddenThisSession] = useState(false)

  const current = useMemo(() => {
    const now = Date.now()
    const notDismissed = NUDGES.find((n) => !state.dismissed[n.key])
    if (notDismissed) return notDismissed
    // Whole cycle dismissed → rotate back to the OLDEST dismissal, but only
    // after the reset window (periodic re-nudge, not daily nagging).
    const entries = NUDGES
      .map((n) => ({ n, ts: Number(state.dismissed[n.key]) || 0 }))
      .sort((a, b) => a.ts - b.ts)
    const oldest = entries[0]
    if (oldest && oldest.ts && now - oldest.ts > NUDGE_RESET_DAYS * DAY_MS) return oldest.n
    return null
  }, [state])

  if (!current || hiddenThisSession) return null

  const dismiss = () => {
    writeState({ dismissed: { ...state.dismissed, [current.key]: Date.now() } })
    setHiddenThisSession(true)
  }

  return (
    <div className="mx-auto max-w-[1180px] px-4 pt-3" data-tour="feature-nudge">
      <div
        className="flex flex-wrap items-center justify-between gap-2 rounded-xl px-3.5 py-2.5"
        style={{ background: 'var(--surface-container, rgba(201,151,28,.08))', border: '1px solid var(--brand-gold)' }}
      >
        <p className="m-0 text-[.78rem] leading-6 text-fg">
          <Icon name="sparkles" size={14} style={{ marginInlineEnd: 6, verticalAlign: '-0.2em', color: 'var(--brand-gold)' }} />
          {current.text}
        </p>
        <span className="flex items-center gap-2 shrink-0">
          <button
            className="btn-navy !min-h-0 rounded-lg px-3 py-1.5 text-[.7rem] font-extrabold"
            onClick={() => { dismiss(); ui.setArea(current.area) }}
          >
            {current.cta}
          </button>
          <button
            className="text-fg-subtle hover:text-fg leading-none p-1"
            onClick={dismiss}
            aria-label="إخفاء الاقتراح"
            title="إخفاء — الاقتراح الجاي يظهر في جلسة لاحقة"
          >
            <Icon name="x" size={14} />
          </button>
        </span>
      </div>
    </div>
  )
}
