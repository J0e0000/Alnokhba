import { useMemo, useState } from 'react'
import Icon from './icons'
import { useUI } from '../shell/UIContext'
import { useLanguage } from '../context/LanguageContext'

// ═══════════════════════════════════════════════════════════════════════════
// FEATURE NUDGE + TUTORIAL (owner live-review item 14 + Part 3B handover) —
// a PERIODIC, rotating, dismissible banner suggesting ONE feature at a time,
// and each nudge carries a SHORT INLINE TUTORIAL: «وريني إزاي» expands the
// banner into 3–4 numbered plain-Arabic steps (what to tap, where) with a
// small icon per step, plus «جربها الآن» that goes straight to the screen.
//
// Hard rules:
//   • never a modal, never a tour overlay, never a blocking step — the
//     expansion happens INSIDE the banner, the page stays interactive;
//   • two dismiss paths: «لاحقاً» (comes back in a later session, rotation
//     continues) and «مش محتاجها» (never again for that feature);
//   • when a feature has been used once, it stops being nudged — usage is
//     marked by the feature's own action path (a tiny localStorage flag
//     written where the action actually happens, no data-layer change);
//   • one suggestion per session, rotating across sessions.
// ═══════════════════════════════════════════════════════════════════════════

const STORAGE_KEY = 'nokhba_nudge_state_v1'
const NUDGE_RESET_DAYS = 14
const DAY_MS = 24 * 60 * 60 * 1000

const NUDGES = [
  {
    key: 'notify-parents',
    text: 'جربت تبعت إشعار لأولياء الأمور؟',
    cta: 'الإشعارات',
    area: 'reports',
    usedFlag: 'nokhba_used_notify_parents',
    steps: [
      ['file-text', 'افتح تبويب «التقارير» من القايمة أو الشريط الجانبي.', 'Open the Reports tab from the menu or the sidebar.'],
      ['edit', 'اختار التقرير اللي عايزه واضغط زر «إرسال».', 'Pick the report you want and press Send.'],
      ['users', 'حدد أولياء الأمور من قايمة المستلمين (تقدر تحدد الكل).', 'Select the parents from the recipient list (you can select all).'],
      ['message', 'اضغط «بدء الإرسال» — الرسايل هتتجمع في «الرسائل» وتبعت واحدة واحدة.', 'Press Start sending — messages queue up in Messages and go out one by one.'],
    ],
  },
  {
    key: 'mobile-attendance',
    text: 'جربت تسجل الحضور من الموبايل؟',
    cta: 'افتح الحصة',
    area: 'sessionsList',
    usedFlag: 'nokhba_used_attendance',
    steps: [
      ['calendar', 'من «الحصص» افتح حصة النهاردة.', 'From Sessions, open today\'s session.'],
      ['users', 'تبويب «الحضور» بيفتح على طول — لستة الطلاب قدامك.', 'The Attendance tab opens right away — your student list is there.'],
      ['check', 'اضغط «حاضر» أو «غائب» جنب كل طالب — الحفظ فوري مفيش زر حفظ.', 'Tap Present or Absent next to each student — it saves instantly, no save button.'],
      ['check', 'خلصت؟ اضغط «إتمام الحضور والمتابعة» فوق وتكمّل باقي التبويبات.', 'Done? Press Complete attendance above and continue through the tabs.'],
    ],
  },
  {
    key: 'qr-cards',
    text: 'جربت تجهز بطاقات QR جاهزة للطباعة لطلابك؟',
    cta: 'كروت QR',
    area: 'students',
    usedFlag: 'nokhba_used_qr_cards',
    steps: [
      ['users', 'افتح تبويب «الطلاب».', 'Open the Students tab.'],
      ['qr', 'اضغط «بطاقات QR» فوق.', 'Press QR cards at the top.'],
      ['download', 'اختار الستايل والطلاب — الملف بيتجهز ويُحمّل PDF جاهز للطباعة.', 'Pick the style and students — the file builds and downloads as a print-ready PDF.'],
    ],
  },
  {
    key: 'calls-queue',
    text: 'جربت قائمة الاتصال — رتب مكالمات اليوم في مكان واحد؟',
    cta: 'الاتصالات',
    area: 'calls',
    usedFlag: 'nokhba_used_calls',
    steps: [
      ['layers', 'افتح «المكالمات» من «المزيد».', 'Open Calls from More.'],
      ['plus', 'اضغط «إضافة اتصالات» واختار الطلاب المطلوب كلامهم.', 'Press Add calls and pick the students you need to call.'],
      ['message', 'كل مكالمة ليها حالة: انتظار / جارٍ / تم — واضغط الرقم يفتح ساعة الهاتف.', 'Each call has a state: waiting / in progress / done — tap the number to open the phone dialer.'],
    ],
  },
  {
    key: 'portal-links',
    text: 'جربت تبعت روابط بوابة الطالب لأولياء الأمور؟',
    cta: 'روابط البوابة',
    area: 'reports',
    usedFlag: 'nokhba_used_portal_links',
    steps: [
      ['file-text', 'افتح تبويب «التقارير».', 'Open the Reports tab.'],
      ['qr', 'اختار «روابط البوابة (QR)».', 'Choose Portal links (QR).'],
      ['message', 'حدد المستلمين — كل رسالة بتحمل رابط الطالب نفسه فقط.', 'Select the recipients — every message carries only that student\'s own link.'],
    ],
  },
]

function readState() {
  try {
    const raw = JSON.parse(localStorage.getItem(STORAGE_KEY) || 'null')
    if (raw && typeof raw === 'object' && raw.dismissed && typeof raw.dismissed === 'object') return raw
  } catch { /* private mode / corrupt */ }
  return { dismissed: {}, forever: {} }
}

function writeState(state) {
  try { localStorage.setItem(STORAGE_KEY, JSON.stringify(state)) } catch { /* private mode */ }
}

/** True once the teacher has used the feature at least once (flag written by
    the feature's own action path). Used features stop being nudged. */
function featureUsed(flag) {
  try { return localStorage.getItem(flag) === '1' } catch { return false }
}

export default function FeatureNudgeBanner() {
  const ui = useUI()
  const { isArabic } = useLanguage()
  const [state, setState] = useState(readState)
  // Dismissal hides the banner for the REST OF THE SESSION — one suggestion
  // per open; the recorded dismissal drives the rotation on the next open.
  const [hiddenThisSession, setHiddenThisSession] = useState(false)
  // Part 3B — inline tutorial expansion (inside the banner; never a modal).
  const [expanded, setExpanded] = useState(false)

  const current = useMemo(() => {
    const now = Date.now()
    const eligible = NUDGES.filter((n) => !featureUsed(n.usedFlag))
    const notDismissed = eligible.find((n) => !state.dismissed[n.key])
    if (notDismissed) return notDismissed
    // Whole cycle dismissed → rotate back to the OLDEST dismissal, but only
    // after the reset window (periodic re-nudge, not daily nagging).
    const entries = eligible
      .map((n) => ({ n, ts: Number(state.dismissed[n.key]) || 0 }))
      .sort((a, b) => a.ts - b.ts)
    const oldest = entries[0]
    if (oldest && oldest.ts && now - oldest.ts > NUDGE_RESET_DAYS * DAY_MS) return oldest.n
    return null
  }, [state])

  if (!current || hiddenThisSession) return null

  const dismissLater = () => {
    const next = { ...state, dismissed: { ...state.dismissed, [current.key]: Date.now() } }
    writeState(next)
    setState(next)
    setHiddenThisSession(true)
  }

  // «مش محتاجها» — never again for THIS feature (kept per teacher/device).
  const dismissForever = () => {
    const next = { ...state, dismissed: { ...state.dismissed, [current.key]: Date.now() }, forever: { ...(state.forever || {}), [current.key]: true } }
    writeState(next)
    setState(next)
    setHiddenThisSession(true)
  }

  return (
    <div className="mx-auto max-w-[1180px] px-4 pt-3" data-tour="feature-nudge">
      <div
        className="rounded-xl px-3.5 py-2.5"
        style={{ background: 'var(--surface-container, rgba(201,151,28,.08))', border: '1px solid var(--brand-gold)' }}
      >
        <div className="flex flex-wrap items-center justify-between gap-2">
          <p className="m-0 text-[.78rem] leading-6 text-fg">
            <Icon name="sparkles" size={14} style={{ marginInlineEnd: 6, verticalAlign: '-0.2em', color: 'var(--brand-gold)' }} />
            {isArabic ? current.text : current.textEn}
          </p>
          <span className="flex items-center gap-2 shrink-0 flex-wrap">
            {!expanded && (
              <button
                className="btn-ghost !min-h-0 rounded-lg px-3 py-1.5 text-[.7rem] font-extrabold"
                onClick={() => setExpanded(true)}
              >
                {isArabic ? 'وريني إزاي' : 'Show me how'}
              </button>
            )}
            <button
              className="text-fg-subtle hover:text-fg leading-none p-1"
              onClick={dismissLater}
              aria-label={isArabic ? 'إخفاء الاقتراح' : 'Dismiss suggestion'}
              title={isArabic ? 'لاحقاً — الاقتراح الجاي يظهر في جلسة لاحقة' : 'Later — the suggestion returns in a later session'}
            >
              <Icon name="x" size={14} />
            </button>
          </span>
        </div>

        {/* Inline tutorial — 3–4 numbered steps + «جربها الآن». Expands inside
            the banner: nothing dims, nothing blocks, one tap on «فهمت» (or the
            ✕) collapses it. */}
        {expanded && (
          <div style={{ borderTop: '1px dashed var(--brand-gold)', marginTop: 10, paddingTop: 10 }} className="nk-fadein">
            <ol style={{ margin: 0, padding: 0, listStyle: 'none', display: 'grid', gap: 8 }}>
              {current.steps.map(([icon, text, textEn], i) => (
                <li key={i} className="flex items-start gap-2.5">
                  <span
                    className="grid place-items-center rounded-lg shrink-0"
                    style={{ width: 26, height: 26, background: 'var(--brand-gold-surface, rgba(201,151,28,.12))', color: 'var(--brand-gold-hover, #86651E)', fontSize: 12, fontWeight: 800 }}
                    aria-hidden="true"
                  >
                    {i + 1}
                  </span>
                  <span className="text-[.76rem] leading-6 text-fg" style={{ minWidth: 0 }}>
                    <Icon name={icon} size={14} style={{ marginInlineEnd: 6, verticalAlign: '-0.2em', color: 'var(--brand-gold)' }} />
                    {isArabic ? text : textEn}
                  </span>
                </li>
              ))}
            </ol>
            <div className="flex flex-wrap items-center gap-2 mt-3">
              <button
                className="btn-navy !min-h-0 rounded-lg px-3.5 py-2 text-[.72rem] font-extrabold"
                onClick={() => { dismissLater(); ui.setArea(current.area) }}
              >
                {isArabic ? 'جربها الآن' : 'Try it now'}
              </button>
              <button
                className="btn-ghost !min-h-0 rounded-lg px-3 py-2 text-[.7rem] font-extrabold"
                onClick={() => setExpanded(false)}
              >
                {isArabic ? 'فهمت — اقفل الشرح' : 'Got it — close'}
              </button>
              <button
                className="text-fg-subtle hover:text-fg text-[.7rem] font-bold underline p-1"
                onClick={dismissForever}
                title={isArabic ? 'مش هيقترح الميزة دي تاني على الجهاز ده' : 'Won\'t suggest this feature again on this device'}
              >
                {isArabic ? 'مش محتاجها' : 'Not for me'}
              </button>
            </div>
          </div>
        )}
      </div>
    </div>
  )
}
