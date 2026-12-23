import { Suspense, useEffect, useMemo, useState, useCallback } from 'react'
import { lazySafe } from '../lib/lazyChunk'
import Icon from '../components/icons'
import { useAuth } from '../context/AuthContext'
import { useLanguage } from '../context/LanguageContext'
import { useTheme } from '../context/ThemeContext'
import { useWorkspace, useWorkspaceMeta } from '../store/WorkspaceStore'
import { useUI } from './UIContext'
import NotificationBell from '../components/NotificationBell'
import UpdateWelcomePopup from '../components/UpdateWelcomePopup'
import BroadcastPopup from '../components/BroadcastPopup'
import FeatureNudgeBanner from '../components/FeatureNudgeBanner'
import { usePlatformUpdates } from '../hooks/usePlatformUpdates'
import InsightsNotifier from '../components/InsightsNotifier'
import OfflineBanner from '../components/OfflineBanner'
import UndoSnackbar from '../components/UndoSnackbar'
import SubscriptionExpiryBanner from '../components/SubscriptionExpiryBanner'
import HistoryModal from '../components/HistoryModal'
// PERF (bundle splitting): the message-queue modal is the ONLY eager window
// into lib/qrPdfWhatsApp (~70 KB of PDF/QR builders). It renders only when a
// send queue is active — lazily, so its graph ships on demand.
const MessageQueueModal = lazySafe(() => import('../components/MessageQueueModal'))
import { getHistoryCount, getRedoCount } from '../lib/undoManager'
import { supabase } from '../lib/supabaseClient'
import { POPUP_MARKER, UPDATE_MARKER } from '../lib/platformUpdates'
import HomePage from '../home/HomePage'
import SessionWorkspace from '../session/SessionWorkspace'
import ExamWorkspace from '../exams/ExamWorkspace'
import HomeworkWorkspace from '../homework/HomeworkWorkspace'
import OnlineExamWorkspace from '../exams/OnlineExamWorkspace'
import TourOverlay from '../components/TourOverlay'
import AreaErrorBoundary from '../components/AreaErrorBoundary'
import '../admin/admin.css'
import AdminIcon, { AGrid, AUsers, ALayers, ACalendar, ABook, AChart, AMessage, AFileText, ASettings, ABell, APlus, AX } from '../admin/icons'

// PERF (bundle splitting): Home and the Session Workspace stay in the main
// bundle (they ARE the daily flow — lazy chunks would add a flash to the
// first paint). Secondary destinations load on demand: opening Students,
// Reports, Settings, or History fetches only that area's chunk, so first
// paint stays light and unrelated area code never runs at startup.
// ANALYTICS RESTRUCTURE: the old "التحليلات" dashboard area was merged into
// فريق التحليل, which now lives INSIDE Settings (owner request) — one simple
// infographic report, no standalone area, no account-menu entry.
const StudentsArea = lazySafe(() => import('../areas/StudentsArea'))
const HistoryArea = lazySafe(() => import('../areas/HistoryArea'))
const ReportsArea = lazySafe(() => import('../areas/ReportsArea'))
const SettingsArea = lazySafe(() => import('../areas/SettingsArea'))
// Part 5: HomeworkArea's standalone tab merged into ExamsHomeworkArea — kept on disk, no longer rendered
const CallQueueArea = lazySafe(() => import('../components/CallQueueArea'))
// Part 1 §3.5: the MessageQueueModal is promoted to a full screen — the
// الرسائل tab and rail item have a destination. §2: the الحصص tab gets a
// light list view over the schedule data the store already fetches.
// Part 5: الرسائل (queue) والحصص (sessionsList) are no longer standalone
// tabs — the send queue lives inside Reports and sessions live inside each
// group (Settings). Their files are kept; deep links redirect below.
const ExamsHomeworkArea = lazySafe(() => import('../areas/ExamsHomeworkArea'))

const AREA_FALLBACK_AR = 'جاري التحميل...'
const AREA_FALLBACK_EN = 'Loading...'

import useIsMobile from './useIsMobile'


const IS_DEMO = Boolean(typeof window !== 'undefined' && window.__NOKHBA_DEMO__)

const AR_DATE = new Intl.DateTimeFormat('ar-EG-u-nu-latn', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' })
const EN_DATE = new Intl.DateTimeFormat('en-GB', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' })

// IA simplification (spec 8): "Student History" is NO LONGER a main nav
// item — history is contextual (open a student → their details/history via
// the name link). The history AREA still renders for the deep link
// (ui.openStudentHistory); it just doesn't compete for navigation space.
// Owner request (2026-12-10): the المجموعات rail tab is GONE — groups are
// managed only inside الإعدادات (the Settings area kept untouched). The
// 'groups' AREA key still exists as a deep-link alias landing on Settings,
// but no rail/bottom-nav item advertises it anymore.
const NAV = [
  { key: 'home', label: 'نظرة عامة', labelEn: 'Overview', icon: 'grid' },
  { key: 'students', label: 'الطلاب', labelEn: 'Students', icon: 'users' },
  { key: 'examsHw', label: 'الاختبارات والواجبات', labelEn: 'Exams & Homework', icon: 'filetext' },
  { key: 'reports', label: 'التقارير', labelEn: 'Reports', icon: 'chart' },
  { key: 'settings', label: 'الإعدادات', labelEn: 'Settings', icon: 'settings' },
]
// §2 mobile bottom bar — exactly five tabs.
const MOBILE_TABS = [
  { key: 'home', label: 'نظرة عامة', labelEn: 'Overview', icon: 'grid' },
  { key: 'students', label: 'الطلاب', labelEn: 'Students', icon: 'users' },
  { key: 'examsHw', label: 'الاختبارات والواجبات', labelEn: 'Exams & Homework', icon: 'filetext' },
  { key: 'reports', label: 'التقارير', labelEn: 'Reports', icon: 'chart' },
]
const MORE_SHEET_ITEMS = [
  { key: 'examsHw', label: 'الاختبارات والواجبات', labelEn: 'Exams & Homework', icon: 'filetext' },
  { key: 'reports', label: 'التقارير', labelEn: 'Reports', icon: 'chart' },
  { key: 'calls', label: 'المكالمات', labelEn: 'Calls', icon: 'layers' },
  { key: 'settings', label: 'الإعدادات', labelEn: 'Settings', icon: 'settings' },
]

// Spotlight tour steps (spec 17–19): targets are data-tour anchors resolved
// at runtime — visible element wins (desktop sidebar vs mobile bottom nav).
const TOUR_STEPS_AR = [
  { target: '[data-tour="today-sessions"]', title: 'حصص اليوم تبدأ من هنا', body: 'كل حصة مجدولة اليوم تظهر كبطاقة. اضغط «فتح الحصة» لتبدأ مساحة العمل: حضور، تفاعل، واجب، امتحان، وتقرير — كلها في شاشة واحدة بدون تنقل.' },
  { target: '[data-tour="stats"]', title: 'نظرة سريعة على يومك', body: 'ثلاث أرقام فقط: عدد حصص اليوم، عدد الطلاب، والإجراءات المعلقة التي تحتاج انتباهك.' },
  { target: '[data-tour="nav-students"]', title: 'الطلاب وإدارتهم', body: 'من هنا تدير الطلاب: إضافة طالب أو عدة طلاب دفعة واحدة، فلترة بالمرحلة أو المجموعة، وإجراءات جماعية (تعيين مجموعة، رسائل، QR) عند تحديد أكثر من طالب.' },
  { target: '[data-tour="nav-examshw"]', title: 'الاختبارات والواجبات', body: 'تبويب واحد للاثنين: قائمة موحدة بفلتر (الكل / الاختبارات / الواجبات) وزر إنشاء واحد يسألك النوع. واجب 10 اختيارات أو صح وغلط يفتح البناء فورًا — التصحيح تلقائي والدرجة تتسجل في الحصة الجاية.' },
  { target: '[data-tour="nav-reports"]', title: 'التقارير الجماعية', body: 'تقارير الحصص المنتهية لكل المجموعة، روابط البوابة (QR)، والقوالب — مع اختيار المستلمين في كل إرسال.' },
  { target: '[data-tour="account"]', title: 'حسابك وإعداداتك', body: 'الإعدادات والمساعدة والخروج موجودة هنا ومن صفحة الإعدادات — عشان تفضل شاشة العمل نظيفة أثناء الحصص.' },
  // Task 66 — الميزات الجديدة (معادين للمجموعة، الدمج الذكي، القائمة السياقية، شريط التحديد)
  { target: '.nk-session-card', title: 'قائمة سريعة بالضغط المطول', body: 'Right-click على الكمبيوتر أو ضغطة مطولة على الموبايل على أي بطاقة حصة أو صف طالب أو مجموعة — تظهر لك كل الإجراءات المتاحة فورًا.' },
  { title: 'مجموعة بمعادين', body: 'من الإعدادات → المجموعات: عدّل أي مجموعة واضف «معاد إضافي» ليوم وميعاد مختلفين — المجموعة تظهر في كل أيام مواعيدها على الشاشة الرئيسية، وكل موعد حصته المستقلة بحضورها ودرجاتها.' },
  { title: 'دمج مجموعتين بذكاء', body: 'اضغط زر الدمج جنب أي مجموعة في الإعدادات: تختار المجموعة الهدف، ونسألك — نفس الوقت ولا كل مجموعة بموعدها؟ والطالب المكرر (نفس الرقم أو نفس الاسم) يتوحد تلقائيًا في سجل واحد بنفس درجاته وحضوره وواجباته، بدون تكرار.' },
  { title: 'حدّد طلاب وشوف الخيارات', body: 'في شاشة الطلاب، حدد أي عدد من الطلاب — شريط الإجراءات يظهر فورًا: تعيين مجموعة، رسالة جماعية، نسخ الأرقام، روابط البوابة، والحذف.' },
]
const TOUR_STEPS_EN = [
  { target: '[data-tour="today-sessions"]', title: "Today's sessions start here", body: 'Every scheduled session is a card. Tap "Open session" to launch the workspace: attendance, interaction, homework, exams and the report — all in one screen.' },
  { target: '[data-tour="stats"]', title: 'Your day at a glance', body: 'Just three numbers: sessions today, students today, and pending actions needing your attention.' },
  { target: '[data-tour="nav-students"]', title: 'Students', body: 'Manage students here: single or bulk add, stage/group filters, and bulk actions (assign group, messages, QR) when you select multiple students.' },
  { target: '[data-tour="nav-examshw"]', title: 'Exams & Homework', body: 'One tab for both: a single list with a type filter (All / Exams / Homework) and one create button that asks what to make. Ready homework templates (10 MCQs, true/false...) generate questions instantly — grading is automatic and grades flow into the next session.' },
  { target: '[data-tour="nav-reports"]', title: 'Batch reports', body: 'Reports for completed sessions, portal (QR) links, and templates — with recipient selection on every send.' },
  { target: '[data-tour="account"]', title: 'Account & settings', body: 'Settings, help and sign-out live here and in the Settings page — keeping the working screen clean during sessions.' },
  // Task 66 — new features (multi-slot groups, smart merge, context menu, bulk bar)
  { target: '.nk-session-card', title: 'Quick actions on long-press', body: 'Right-click on PC or long-press on mobile on any session card, student row or group — every available action appears instantly.' },
  { title: 'One group, two slots', body: 'Settings → Groups: edit any group and add an extra weekly slot on a different day and time — the group shows on Home on every scheduled day, each slot is its own session.' },
  { title: 'Smart group merge', body: 'Press the merge button next to any group in Settings: pick the target group, and choose — same time, or each keeps its slot? Duplicate students (same phone or same name) are automatically unified into one record keeping all grades, attendance and homework.' },
  { title: 'Select students, see actions', body: 'In the Students screen, select any number of students — the action bar appears instantly: assign group, batch message, copy phone numbers, portal links, and delete.' },
]

export default function AppShell({ onOpenAdmin }) {
  const { profile, signOut, isAssistant, ownerProfile } = useAuth()
  const { lang, isArabic, toggleLang } = useLanguage()
  const { isDark, toggleTheme } = useTheme()
  const ws = useWorkspace()
  const wsMeta = useWorkspaceMeta()
  const ui = useUI()
  const isMobile = useIsMobile()

  // FOCUS MODE (mobile UX restructure): while the teacher is inside a session
  // task on a phone, the global chrome (top bar with theme/lang/account, the
  // bottom navigation, the sidebar) does NOT render at all — it is a real
  // unmount, not a CSS hide — so nothing competes with the current task and
  // nothing keeps re-rendering behind it. "Exit Focus" (in the workspace's
  // focused header) leaves the task back to Home; it is NEVER logout.
  // الامتحان المنفصل يدخل نفس وضع التركيز — نفس فكرة الحصة.
  const focusActive = isMobile && (ui.area === 'session' || ui.area === 'exam' || ui.area === 'task' || ui.area === 'onlineExam')

  const [accountOpen, setAccountOpen] = useState(false)
    // Part 1 §2 — الرسائل badge: the queue's pending count (never merged with
  // any other number; §3.5). المزيد sheet state.
  const [moreOpen, setMoreOpen] = useState(false)
  const MORE_KEYS = new Set(['reports', 'calls', 'settings'])
  const queueBadge = (ui.queue?.items || []).filter((_, i) => { const st = ui.queue?.status?.[i]; return !st || st === 'pending' }).length
  // Bumps after the center closes so the tab launcher badge re-syncs with
  // reads that happened inside the modal (badge/tab/list agreement).
    // ✨ unread platform-update count — shared by the ◔ launcher AND the 🔔
  // bell (review round 2, note b). refreshKey flips as the center opens and
  // closes so both badges re-sync after read.
  const { popupState, dismissPopup, openPopup } = usePlatformUpdates()
  const historyOpen = ui.historyOpen
  const setHistoryOpen = ui.setHistoryOpen
  const [historyCount, setHistoryCount] = useState(getHistoryCount())
  const [dismissedBroadcasts, setDismissedBroadcasts] = useState(() => {
    try { return JSON.parse(localStorage.getItem('dismissedBroadcasts') || '[]') } catch { return [] }
  })

  useEffect(() => {
    // PAGE VISIBILITY + low-wake rule (owner spec 2026-12): this refresh only
    // mirrors a localStorage counter — no network — but it still wakes the
    // tab every 4s. 10s + paused while hidden + one refresh on return.
    const refresh = () => setHistoryCount(getHistoryCount())
    const tick = () => { if (document.visibilityState === 'visible') refresh() }
    const onVisible = () => { if (document.visibilityState === 'visible') refresh() }
    const timer = window.setInterval(tick, 10000)
    document.addEventListener('visibilitychange', onVisible)
    return () => { window.clearInterval(timer); document.removeEventListener('visibilitychange', onVisible) }
  }, [])

  const dismissBroadcast = (id) => {
    const next = [...dismissedBroadcasts, id]
    setDismissedBroadcasts(next)
    localStorage.setItem('dismissedBroadcasts', JSON.stringify(next))
  }

  const dateLabel = useMemo(() => (isArabic ? AR_DATE : EN_DATE).format(new Date()), [isArabic])
  const brandName = ws.settings ? null : null
  void brandName

  // Sessions are launched from the overview (today cards), so an open session
  // highlights نظرة عامة — there is no المجموعات tab to highlight anymore.
  const activeNav = (ui.area === 'session') ? 'home'
    : (ui.area === 'task' || ui.area === 'onlineExam' || ui.area === 'exam'
       || ui.area === 'homework' || ui.area === 'exams') ? 'examsHw'
    : ui.area

  // LOGOUT SAFETY (UX restructure): logout lives ONLY in the account menu
  // (under the user's name) and in Settings — never in the bottom navigation
  // or next to workflow actions — and always asks for confirmation first.
  const handleSignOut = async () => {
    setAccountOpen(false)
    const ok = await ui.askConfirm(
      ui.area === 'session'
        ? (isArabic
            ? 'أنت جوه مساحة حصة — كل علامة بتتحفظ فورًا ومحفوظة. تحب تسجل الخروج؟'
            : 'You are inside a session workspace — every mark is saved instantly. Sign out?')
        : (isArabic ? 'تسجيل الخروج من حسابك؟' : 'Sign out of your account?'),
      { title: isArabic ? 'تسجيل الخروج' : 'Sign out', confirmLabel: isArabic ? 'تسجيل الخروج' : 'Sign out', danger: true },
    )
    if (ok) await signOut()
  }

  const roleLabel = profile?.is_admin
    ? (isArabic ? 'مدير النظام' : 'Administrator')
    : isAssistant
      ? (isArabic ? `مساعد لدى ${ownerProfile?.full_name || ''}` : `Assistant to ${ownerProfile?.full_name || ''}`)
      : (isArabic ? 'مدرس' : 'Teacher')

  // AUTO-RESTORE ON SEND (owner spec «المؤرشف يبقى قابل للإرسال», 2026-12):
  // pressing إرسال on an ARCHIVED student's queue item silently restores him
  // in the background (best-effort, never awaited — WhatsApp must open
  // instantly and the queue never waits on the server). No dead-end state:
  // the message goes out whether or not the restore succeeds, and the
  // student shows up in the active lists the moment it lands.
  const handleQueueSendTap = () => {
    const item = ui.queue.items?.[ui.queue.index]
    if (item?.archived && item?.key && ws?.restoreStudents) {
      ws.restoreStudents([item.key], { silent: true }).catch(() => { /* non-blocking by design */ })
    }
    ui.markQueueSent()
  }

  const nav = (
    <>
      {NAV.map((item) => (
        <button
          key={item.key}
          className={`nav-btn ${activeNav === item.key ? 'active' : ''}`}
          aria-current={activeNav === item.key ? 'page' : undefined}
          data-tour={item.key === 'students' ? 'nav-students' : item.key === 'examsHw' ? 'nav-examshw' : item.key === 'reports' ? 'nav-reports' : undefined}
          onClick={() => ui.setArea(item.key)}
        >
          <Icon name={item.icon} size={18} />
          <span>{isArabic ? item.label : item.labelEn}</span>
        </button>
      ))}
      <div className="mt-5 pt-4 text-[.68rem] leading-6" style={{ borderTop: '1px solid rgba(255,255,255,.12)', color: '#aebad0' }}>
        {isAssistant && ownerProfile ? (
          <span>{isArabic ? `تعمل كمساعد لـ ${ownerProfile.full_name}` : `Working as assistant to ${ownerProfile.full_name}`}</span>
        ) : (
          <span>{isArabic ? 'مسار الحصص الجديد — كل الحصة في مساحة واحدة بدون تنقل.' : 'New session flow — the whole session in one place, no jumping around.'}</span>
        )}
      </div>
    </>
  )

  // QUEUE CHIPS IN FLOW (QA 2026-12, P3): the resume chip used to be a
  // `fixed` overlay pinned to the top of the viewport, so on mobile it sat on
  // top of the session title and the search box. It now renders in the normal
  // flow at the top of the content column, which pushes the page down instead
  // of covering a title or an input.
  const restoredChip = (ui.queueRestored && !ui.queue.open && ui.queue.items.length > 0) ? (
    <div
      className="flex flex-wrap items-center gap-2 rounded-xl px-3 py-1.5 w-full sm:w-auto"
      style={{ background: 'var(--surface)', border: '1px solid var(--info-border, rgba(37,99,235,.35))', color: 'var(--info-strong, #2563eb)' }}
      role="status"
    >
      <span className="text-[.7rem] font-extrabold">
        <Icon name="history" size={13} style={{ marginInlineEnd: 5, verticalAlign: '-0.15em' }} />
        {isArabic ? 'تم استعادة قائمتك السابقة — كمّل من حيث وقفت' : 'Your previous list was restored — continue where you stopped'}
      </span>
      <button className="leading-none text-fg-subtle hover:text-fg" onClick={ui.clearQueueRestored} aria-label={isArabic ? 'إخفاء' : 'Dismiss'}><Icon name="x" size={13} /></button>
    </div>
  ) : null

  const resumeChip = (!ui.queue.open && ui.queue.index < ui.queue.items.length) ? (
    <div
      className="flex flex-wrap items-center gap-2 rounded-xl px-3 py-1.5 w-full sm:w-auto"
      style={{ background: 'var(--surface)', border: '1px solid var(--brand-gold)' }}
      role="status"
    >
      <button className="text-[.7rem] font-extrabold" onClick={ui.reopenQueue}>
        <Icon name="pause" size={13} style={{ marginInlineEnd: 5, verticalAlign: '-0.15em' }} />
        {isArabic
          ? `استكمال قائمة الإرسال (${ui.queue.items.length - ui.queue.index} متبقي)`
          : `Resume send queue (${ui.queue.items.length - ui.queue.index} left)`}
      </button>
      <button className="text-fg-subtle hover:text-fg leading-none" onClick={ui.discardQueue} aria-label={isArabic ? 'إلغاء القائمة المتبقية' : 'Discard the remaining list'}><Icon name="x" size={13} /></button>
    </div>
  ) : null

  return (
    <div className={`nk-shell min-h-screen flex flex-col${focusActive ? ' nk-focus' : ''}`} style={{ background: 'var(--app-bg)' }}>
      {/* ── Top bar — unmounted during mobile Focus Mode ────────── */}
      {!focusActive && (
      <header
        className="sticky top-0 z-40 border-b border-subtle"
        style={{ background: 'var(--surface)', backdropFilter: 'none' }}
      >
        <div className="mx-auto max-w-[1180px] px-4 py-2.5 flex items-center gap-3">
          <button className="flex items-center gap-2.5 shrink-0" onClick={() => ui.setArea('home')} aria-label="النخبة — الرئيسية">
            <span
              className="grid place-items-center w-10 h-10 rounded-2xl shrink-0"
              style={{ background: '#F6F1E4', border: '1px solid rgba(11,31,58,0.10)' }}
              aria-hidden="true"
            >
              {/* Part 5 item 2 — the new logo mark (bare, transparent; the
                  span around it stays the cream tile of the navy/gold design) */}
              <img src="/nokhba-mark-bare.svg" width="27" height="27" alt="" />
            </span>
            <span className="hidden sm:block text-right leading-tight">
              <b className="block text-[.95rem]">{isArabic ? 'النخبة' : 'ALNOKHBA'}</b>
              <small className="block text-[.66rem] text-fg-muted">{isArabic ? 'إدارة الحصص الذكية' : 'Session Pipeline'}</small>
            </span>
          </button>

          <span className="hidden md:inline text-[.7rem] text-fg-muted ms-1">{dateLabel}</span>
          {IS_DEMO && (
            <span className="nk-pill nk-pill-gold !py-1 !text-[.62rem]" title="بيئة عرض تجريبية — أضف VITE_SUPABASE_URL و VITE_SUPABASE_ANON_KEY للاتصال بقاعدة البيانات الحقيقية">
              بيئة تجريبية
            </span>
          )}

          <div className="flex items-center gap-1.5 ms-auto">
            <OfflineBanner isOnline={ws.isOnline} pending={wsMeta.queuePending ?? 0} syncing={Boolean(wsMeta.queueSyncing)} onManualSync={ws.syncPendingSaves} />
            {/* OWNER LIVE-REVIEW (item 4): the EN toggle and the dark-mode
                button exist on desktop only («hidden lg:grid») — at 390px
                phone width they vanished from the header entirely. They are
                header controls now on every width; undo/history stay
                desktop-only (both remain reachable on mobile from Settings). */}
            <button
              className="grid w-9 h-9 place-items-center rounded-xl border border-subtle text-fg-muted hover:text-fg"
              onClick={toggleTheme}
              title={isArabic ? (isDark ? 'الوضع الفاتح' : 'الوضع الليلي') : (isDark ? 'Light mode' : 'Dark mode')}
              aria-label={isArabic ? (isDark ? 'الوضع الفاتح' : 'الوضع الليلي') : (isDark ? 'Switch to light mode' : 'Switch to dark mode')}
            >
              <Icon name={isDark ? 'sun' : 'moon'} size={18} />
            </button>
            <button
              className="grid w-9 h-9 place-items-center rounded-xl border border-subtle text-fg-muted hover:text-fg text-[.7rem] font-black"
              onClick={toggleLang}
              title="العربية / English"
            >
              {lang === 'ar' ? 'EN' : 'ع'}
            </button>
            <NotificationBell
              broadcasts={ws.broadcasts}
              dismissedBroadcasts={dismissedBroadcasts}
              onDismiss={dismissBroadcast}
              onSelectStudent={(sid) => ui.openStudentHistory?.(sid)}
              onOpenInsights={() => ui.openInsights()}
              onOpenUpdatePopup={() => openPopup()}
            />
            <button
              className="hidden lg:grid w-9 h-9 place-items-center rounded-xl border border-subtle text-fg-muted hover:text-fg"
              onClick={() => { ws.handleUndo(); }}
              title="تراجع"
              aria-label="تراجع"
            >
              <Icon name="rotate-ccw" size={18} />
            </button>
            <button
              className="hidden lg:grid w-9 h-9 place-items-center rounded-xl border border-subtle text-fg-muted hover:text-fg"
              onClick={() => setHistoryOpen(true)}
              title="سجل العمليات"
              aria-label="سجل العمليات"
            >
              <Icon name="hourglass" size={18} />
            </button>
            {profile?.is_admin && !isAssistant && (
              <button
                className="grid w-9 h-9 place-items-center rounded-xl border border-subtle text-fg-muted hover:text-fg"
                onClick={onOpenAdmin}
                title="لوحة الأدمن"
              >
                <Icon name="shield" size={18} />
              </button>
            )}
            <div className="nk-account-anchor" data-tour="account">
              <button
                className="w-9 h-9 rounded-xl grid place-items-center text-[.72rem] font-black"
                style={{ background: 'var(--brand-navy)', color: '#fff' }}
                onClick={() => setAccountOpen((o) => !o)}
                title={profile?.full_name}
                aria-haspopup="menu"
                aria-expanded={accountOpen}
              >
                {(profile?.full_name || 'ن').slice(0, 1)}
              </button>
            </div>
          </div>
        </div>
      </header>
      )}

      {/* ── Subscription ending awareness (≤3 days left): persistent warning
          under the header so renewal happens BEFORE the SubscriptionGate
          pauses the account. Hidden in Focus Mode (session owns the screen). ── */}
      {!focusActive && <SubscriptionExpiryBanner />}

      {/* ── OWNER LIVE-REVIEW item 14: periodic rotating feature nudge —
          dismissible slim banner, one suggestion per open, never a modal. ── */}
      {!focusActive && <FeatureNudgeBanner />}

      {/* ── Body ────────────────────────────────────────────────── */}
      <div
        className={`mx-auto w-full flex-1 pt-4 flex gap-5 items-start ${focusActive ? 'max-w-[760px] px-2 pb-28' : 'max-w-[1180px] px-4 nk-main-pad'}`}
      >
        {/* Desktop rail: card background, five items, teacher card pinned to
            the bottom. المجموعات lives inside الإعدادات (owner request). */}
        <aside className="hidden lg:block w-[250px] shrink-0 nka" aria-label="التنقل الرئيسي">
          {/* Sticky (usability pass 2026-12): long areas (students list, reports)
              used to scroll the rail away — now it stays while content scrolls. */}
          <div className="nka-rail" style={{ height: 'auto', position: 'sticky', top: 72 }}>
            <div className="nka-railbrand">
              <div className="nka-brandrow">
                <span className="nka-mark">
                  {ws.settings?.branding?.logo_url || profile?.branding?.logo_url
                    ? <img src={ws.settings?.branding?.logo_url || profile?.branding?.logo_url} alt="" />
                    : <img src="/nokhba-mark-bare.svg" alt="" />}
                </span>
                <b>{isArabic ? 'النخبة Edu' : 'ALNOKHBA Edu'}</b>
              </div>
              <small>{isArabic ? 'لوحة المدرّس' : 'Teacher panel'}</small>
            </div>
            <nav className="nka-railnav" style={{ display: 'flex', flexDirection: 'column', gap: 2 }}>
              {NAV.map((item) => {
                const active = activeNav === item.key
                return (
                  <button
                    key={item.key}
                    className={`nka-railitem ${active ? 'nka-active' : ''}`}
                    data-tour={item.key === 'students' ? 'nav-students' : item.key === 'examsHw' ? 'nav-examshw' : item.key === 'reports' ? 'nav-reports' : undefined}
                    onClick={() => {
                      if (item.key === 'examsHw') { ui.setArea('examsHw'); return }
                      ui.setArea(item.key)
                    }}
                  >
                    <AdminIcon name={item.icon} size={18} />
                    <span>{isArabic ? item.label : item.labelEn}</span>
                  </button>
                )
              })}
            </nav>
            <div className="nka-railteacher">
              <span className="nka-avatarbtn" style={{ width: 34, height: 34, fontSize: 12 }}>{(profile?.full_name || 'ن').slice(0, 1)}</span>
              <div style={{ minWidth: 0 }}>
                <div className="nka-name" style={{ whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>{profile?.full_name || ''}</div>
                <div className="nka-sub">{(ws.students || []).length} طالب</div>
              </div>
            </div>
          </div>
        </aside>

        <main className="flex-1 min-w-0">
          {(restoredChip || resumeChip) && (
            <div className="flex flex-col gap-1.5 items-start mb-2">{restoredChip}{resumeChip}</div>
          )}
          {ui.area === 'home' && <AreaErrorBoundary area='home'><HomePage /></AreaErrorBoundary>}
          {ui.area === 'session' && <AreaErrorBoundary area='session'><SessionWorkspace params={ui.sessionParams} /></AreaErrorBoundary>}
          {ui.area === 'exam' && <AreaErrorBoundary area='exam'><ExamWorkspace params={ui.examParams} /></AreaErrorBoundary>}
          {ui.area === 'task' && <AreaErrorBoundary area='task'><HomeworkWorkspace params={ui.taskParams} /></AreaErrorBoundary>}
          {ui.area === 'onlineExam' && <AreaErrorBoundary area='onlineExam'><OnlineExamWorkspace params={ui.oeParams} /></AreaErrorBoundary>}
          <Suspense fallback={<div className="py-10 text-center text-sm text-fg-muted" role="status">{isArabic ? AREA_FALLBACK_AR : AREA_FALLBACK_EN}</div>}>
            {ui.area === 'students' && <AreaErrorBoundary area='students'><StudentsArea /></AreaErrorBoundary>}
            {ui.area === 'history' && <AreaErrorBoundary area='history'><HistoryArea /></AreaErrorBoundary>}
            {(ui.area === 'examsHw' || ui.area === 'homework' || ui.area === 'exams') && <AreaErrorBoundary area='examsHw'><ExamsHomeworkArea /></AreaErrorBoundary>}
            {ui.area === 'reports' && <AreaErrorBoundary area='reports'><ReportsArea /></AreaErrorBoundary>}
            {ui.area === 'calls' && <AreaErrorBoundary area='calls'><CallQueueArea /></AreaErrorBoundary>}
            {/* Part 5: الرسائل live inside Reports — the standalone tab is
                hidden, deep links land on Reports (data untouched). */}
            {ui.area === 'queue' && <AreaErrorBoundary area='reports'><ReportsArea /></AreaErrorBoundary>}
            {/* Part 5: sessions live inside each group (Settings) — the
                standalone الحصص tab is hidden, deep links land on groups. */}
            {ui.area === 'sessionsList' && <AreaErrorBoundary area='settings'><SettingsArea /></AreaErrorBoundary>}
            {ui.area === 'settings' && <AreaErrorBoundary area='settings'><SettingsArea /></AreaErrorBoundary>}
            {/* legacy 'insights'/'analytics' deep links land in Settings —
                فريق التحليل lives there now (one infographic report). */}
            {(ui.area === 'insights' || ui.area === 'analytics') && <AreaErrorBoundary area='settings'><SettingsArea /></AreaErrorBoundary>}
          </Suspense>
        </main>
      </div>

      {/* ── Mobile floating pill nav — navigation ONLY, hidden during Focus
          Mode: the session task owns the screen. Icons-only glass bill above
          the content; «المزيد» opens the same bottom sheet. Logout lives in
          the account menu: a stray tap here must never end the session. ── */}
      {!focusActive && (
      <div className="nk-dock-wrap lg:hidden">
        <nav className="nk-dock-pill" aria-label={isArabic ? 'التنقل' : 'Navigation'} data-tour="bottom-nav">
          {MOBILE_TABS.map((item) => (
            <button
              key={item.key}
              className={`nk-dock-tab ${activeNav === item.key ? 'nk-dock-tab--on' : ''}`}
              onClick={() => ui.setArea(item.key)}
              aria-label={isArabic ? item.label : item.labelEn}
              aria-current={activeNav === item.key ? 'page' : undefined}
              data-tour={item.key === 'students' ? 'nav-students' : item.key === 'examsHw' ? 'nav-examshw' : undefined}
            >
              <AdminIcon name={item.icon} size={22} />
            </button>
          ))}
          <button
            className={`nk-dock-tab ${MORE_KEYS.has(activeNav) ? 'nk-dock-tab--on' : ''}`}
            onClick={() => setMoreOpen(true)}
            aria-label={isArabic ? 'المزيد' : 'More'}
            aria-current={MORE_KEYS.has(activeNav) ? 'page' : undefined}
          >
            <AGrid size={22} />
          </button>
        </nav>
      </div>
      )}
      {/* المزيد sheet (Part 1 §2): the low-frequency destinations, never a modal. */}
      {moreOpen && (
        <div
          className="lg:hidden"
          style={{ position: 'fixed', inset: 0, zIndex: 55, background: 'rgba(14,33,72,.38)', display: 'flex', alignItems: 'flex-end', justifyContent: 'center' }}
          onClick={() => setMoreOpen(false)}
        >
          <div
            className="nka"
            style={{ background: 'var(--nka-card)', borderRadius: '18px 18px 0 0', width: '100%', maxWidth: 430, padding: '10px 18px 26px', marginBottom: 'calc(var(--nk-dock-gap) + var(--nk-dock-h) + 12px + env(safe-area-inset-bottom, 0px))' }}
            onClick={(e) => e.stopPropagation()}
            role="dialog"
            aria-modal="true"
            aria-label={isArabic ? 'المزيد' : 'More'}
          >
            <div style={{ width: 36, height: 4, borderRadius: 2, background: 'var(--nka-line, #E9DFC9)', margin: '4px auto 10px' }} />
            <div className="nka-sheet-head" style={{ display: 'flex', alignItems: 'center', gap: 10, marginBottom: 8 }}>
              <h3 style={{ fontSize: 15, fontWeight: 800, color: 'var(--nka-navy)', margin: 0, flex: 1 }}>{isArabic ? 'المزيد' : 'More'}</h3>
              <button className="nka-bellbtn" onClick={() => setMoreOpen(false)} aria-label="إغلاق"><AX size={14} /></button>
            </div>
            {MORE_SHEET_ITEMS.map((item) => (
              <button
                key={item.key}
                className="nka-railitem"
                onClick={() => { setMoreOpen(false); ui.setArea(item.key) }}
              >
                <AdminIcon name={item.icon} size={18} />
                <span>{isArabic ? item.label : item.labelEn}</span>
              </button>
            ))}
          </div>
        </div>
      )}


      {/* ── Overlays ────────────────────────────────────────────── */}
      {accountOpen && profile && (
        <>
          <div className="nk-account-backdrop" onClick={() => setAccountOpen(false)} aria-hidden="true" />
          <div
            className="fixed z-[61]"
            style={{ position: 'fixed', insetInlineEnd: 'max(1rem, calc((100vw - 1180px) / 2 + 1rem))', top: '64px' }}
          >
            <div className="nk-account-menu" role="menu" aria-label={isArabic ? 'الحساب' : 'Account'}>
              <div className="nk-account-menu__head">
                <b>{profile.full_name}</b>
                <small>{roleLabel}{profile.email ? ` · ${profile.email}` : ''}</small>
              </div>
              {/* فريق التحليل moved inside الإعدادات (owner request) — the
                  account menu keeps only the settings destination. */}
              <button
                className="nk-account-menu__item"
                role="menuitem"
                onClick={() => { setAccountOpen(false); ui.setArea('settings') }}
              >
                <Icon name="settings" size={16} />
                <span>{isArabic ? 'الإعدادات' : 'Settings'}</span>
              </button>
              <button
                className="nk-account-menu__item nk-account-menu__item--logout"
                role="menuitem"
                onClick={handleSignOut}
              >
                <Icon name="log-out" size={16} />
                <span>{isArabic ? 'تسجيل الخروج' : 'Sign out'}</span>
              </button>
            </div>
          </div>
        </>
      )}
      {/* ONE-TIME welcome popup (note #23): what's new + short tutorial,
          shown on the first open per teacher, dismissed forever after. */}
      {popupState === 'show' && <UpdateWelcomePopup onDismiss={dismissPopup} />}
      {/* ── OWNER LIVE-REVIEW item 13: a message sent by the admin pops up
          when the teacher opens the app — NON-BLOCKING (no backdrop, page
          stays interactive) and dismissible (✕ / auto-hide); dismissal uses
          the same remembered flow as the bell. Expired broadcasts never
          reach here — the store already applies the message lifetime. ── */}
      {!focusActive && (
        <BroadcastPopup
          broadcasts={ws.broadcasts}
          dismissedBroadcasts={dismissedBroadcasts}
          onDismiss={dismissBroadcast}
        />
      )}
      <HistoryModal
        open={historyOpen}
        onClose={() => setHistoryOpen(false)}
        onRestore={async (id) => { await ws.handleHistoryRestore(id) }}
        onRedo={() => ws.handleRedo()}
        canRedo={wsMeta.canRedo}
        redoCount={getRedoCount()}
      />
      {(ui.queue.open || (ui.queue.items.length > 0 && ui.queue.index < ui.queue.items.length)) && (
        <Suspense fallback={null}>
          <MessageQueueModal
            open={ui.queue.open}
            onClose={ui.closeQueue}
            queue={ui.queue.items}
            index={ui.queue.index}
            status={ui.queue.status}
            onMarkSent={handleQueueSendTap}
            onSkip={ui.skipQueueItem}
            onMove={ui.moveQueue}
            onJump={ui.jumpQueueTo}
            onFinish={ui.finishQueue}
            onEditMessage={ui.updateQueueItemMessage}
            sentKeys={ui.queueSentKeys}
          />
        </Suspense>
      )}
      {/* Paused send batch + session-recovery notice live in the content
          column above (P3) — never as a fixed overlay over a title or input. */}
      {/* فريق التحليل greeting (owner request): when the weekly window is due
          the analysis runs quietly in the background and ONE non-blocking
          entry lands in the notification bell — never a popup over the UI. */}
      <InsightsNotifier />
      <UndoSnackbar
        visible={wsMeta.undoSnackbar.visible}
        message={wsMeta.undoSnackbar.message}
        onUndo={() => ws.handleUndo()}
        onRedo={() => ws.handleRedo()}
        canRedo={wsMeta.canRedo}
        onDismiss={() => wsMeta.setUndoSnackbar({ visible: false, message: '' })}
        onHistory={() => setHistoryOpen(true)}
        historyCount={historyCount}
      />
      {/* Spotlight tour (spec 17–19) — started from Settings → Help & Support;
          skipping/finishing always restores the UI. */}
      {ui.tourActive && (
        <TourOverlay
          steps={isArabic ? TOUR_STEPS_AR : TOUR_STEPS_EN}
          onDone={() => {
            ui.setTourActive(false)
            try { localStorage.setItem('nokhba_tour_done_v1', '1') } catch { /* ignore */ }
          }}
        />
      )}
    </div>
  )
}

