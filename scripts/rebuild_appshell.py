#!/usr/bin/env python3
"""AppShell chrome rebuild (Part 1 §2 of the handover):
- desktop nk-sidebar  -> nka rail, nine items in the drawn order + teacher card
- mobile bottom nav   -> five tabs (نظرة عامة، الطلاب، الحصص، الرسائل، المزيد)
  with the gold queue badge on الرسائل and المزيد opening a small sheet
- new areas rendered: queue (الرسائل) and sessionsList (الحصص)
Everything else in the shell (focus mode, account menu, banners) untouched.
"""
import re

P = "/home/z/my-project/frontend/src/shell/AppShell.jsx"
s = open(P, encoding="utf-8").read()

# 1. imports
s = s.replace(
    "import AreaErrorBoundary from '../components/AreaErrorBoundary'\n",
    "import AreaErrorBoundary from '../components/AreaErrorBoundary'\n"
    "import '../admin/admin.css'\n"
    "import AdminIcon, { AGrid, AUsers, ALayers, ACalendar, ABook, AChart, AMessage, AFileText, ASettings, ABell, APlus, AX } from '../admin/icons'\n",
)
s = s.replace(
    "const CallQueueArea = lazySafe(() => import('../components/CallQueueArea'))\n",
    "const CallQueueArea = lazySafe(() => import('../components/CallQueueArea'))\n"
    "// Part 1 §3.5: the MessageQueueModal is promoted to a full screen — the\n"
    "// الرسائل tab and rail item have a destination. §2: the الحصص tab gets a\n"
    "// light list view over the schedule data the store already fetches.\n"
    "const QueueArea = lazySafe(() => import('../areas/QueueArea'))\n"
    "const SessionsListArea = lazySafe(() => import('../areas/SessionsListArea'))\n",
)

# 2. NAV: the rail's nine items in the drawn order (§2). المجموعات maps to
#    settings (where groups are managed) and keeps its own rail label.
old_nav = """const NAV = [
  { key: 'home', label: 'نظرة عامة', labelEn: 'Overview', icon: 'layout-dashboard' },
  { key: 'students', label: 'الطلاب', labelEn: 'Students', icon: 'trophy' },
  { key: 'homework', label: 'الواجبات', labelEn: 'Homework', icon: 'pencil' },
  { key: 'reports', label: 'التقارير', labelEn: 'Reports', icon: 'arrow-up-right' },
  { key: 'calls', label: 'الاتصالات', labelEn: 'Calls', icon: 'phone-call' },
  { key: 'settings', label: 'الإعدادات', labelEn: 'Settings', icon: 'settings' },
]
const MOBILE_NAV = NAV"""
new_nav = """// Part 1 §2 — desktop rail: nine items in the drawn order. المجموعات is the
// groups section (managed in Settings); الاتصالات (call queue, owner item A2)
// stays reachable from المزيد on mobile and from the overview actions.
const NAV = [
  { key: 'home', label: 'نظرة عامة', labelEn: 'Overview', icon: 'grid' },
  { key: 'students', label: 'الطلاب', labelEn: 'Students', icon: 'users' },
  { key: 'groups', label: 'المجموعات', labelEn: 'Groups', icon: 'layers' },
  { key: 'sessionsList', label: 'الحصص', labelEn: 'Sessions', icon: 'calendar' },
  { key: 'homework', label: 'الواجبات', labelEn: 'Homework', icon: 'book' },
  { key: 'exams', label: 'الامتحانات', labelEn: 'Exams', icon: 'filetext' },
  { key: 'queue', label: 'الرسائل', labelEn: 'Messages', icon: 'message' },
  { key: 'reports', label: 'التقارير', labelEn: 'Reports', icon: 'chart' },
  { key: 'settings', label: 'الإعدادات', labelEn: 'Settings', icon: 'settings' },
]
// §2 mobile bottom bar — exactly five tabs.
const MOBILE_TABS = [
  { key: 'home', label: 'نظرة عامة', labelEn: 'Overview', icon: 'grid' },
  { key: 'students', label: 'الطلاب', labelEn: 'Students', icon: 'users' },
  { key: 'sessionsList', label: 'الحصص', labelEn: 'Sessions', icon: 'calendar' },
  { key: 'queue', label: 'الرسائل', labelEn: 'Messages', icon: 'message' },
]
const MORE_SHEET_ITEMS = [
  { key: 'homework', label: 'الواجبات', labelEn: 'Homework', icon: 'book' },
  { key: 'exams', label: 'الامتحانات', labelEn: 'Exams', icon: 'filetext' },
  { key: 'reports', label: 'التقارير', labelEn: 'Reports', icon: 'chart' },
  { key: 'calls', label: 'الاتصالات', labelEn: 'Calls', icon: 'layers' },
  { key: 'settings', label: 'الإعدادات', labelEn: 'Settings', icon: 'settings' },
]"""
assert old_nav in s, "NAV block not found"
s = s.replace(old_nav, new_nav)

# 3. activeNav: map rail keys
old_active = """  const activeNav = ui.area === 'session' ? 'home'
    : (ui.area === 'task' || ui.area === 'onlineExam') ? 'homework'
    : ui.area"""
new_active = """  const activeNav = ui.area === 'session' ? 'sessionsList'
    : (ui.area === 'task' || ui.area === 'onlineExam') ? 'homework'
    : (ui.area === 'exam') ? 'exams'
    : ui.area"""
assert old_active in s, "activeNav not found"
s = s.replace(old_active, new_active)

# 4. desktop sidebar -> rail
old_aside = """        {/* Desktop sidebar (prototype: navy band) */}
        <aside className="hidden lg:block w-[215px] shrink-0 nk-sidebar" aria-label="التنقل الرئيسي">
          <h3>{isArabic ? 'مساحة المدرس' : 'Teacher Space'}</h3>
          <nav className="grid gap-2">{nav}</nav>
        </aside>"""
new_aside = """        {/* Desktop rail (Part 1 §2): card background, nine items in the drawn
            order, gold badge on الرسائل, teacher card pinned to the bottom. */}
        <aside className="hidden lg:block w-[250px] shrink-0 nka" aria-label="التنقل الرئيسي">
          <div className="nka-rail" style={{ height: 'auto' }}>
            <div className="nka-railbrand">
              <div className="nka-brandrow">
                <span className="nka-mark">
                  {ws.settings?.branding?.logo_url || profile?.branding?.logo_url
                    ? <img src={ws.settings?.branding?.logo_url || profile?.branding?.logo_url} alt="" />
                    : <b style={{ fontSize: 13 }}>ن</b>}
                </span>
                <b>{isArabic ? 'النخبة Edu' : 'ALNOKHBA Edu'}</b>
              </div>
              <small>{isArabic ? 'لوحة المدرس' : 'Teacher panel'}</small>
            </div>
            <nav className="nka-railnav" style={{ display: 'flex', flexDirection: 'column', gap: 2 }}>
              {NAV.map((item) => {
                const active = activeNav === item.key || (item.key === 'groups' && ui.area === 'settings')
                return (
                  <button
                    key={item.key}
                    className={`nka-railitem ${active ? 'nka-active' : ''}`}
                    data-tour={item.key === 'students' ? 'nav-students' : item.key === 'homework' ? 'nav-homework' : item.key === 'reports' ? 'nav-reports' : undefined}
                    onClick={() => {
                      if (item.key === 'groups') { ui.setArea('settings'); return }
                      if (item.key === 'exams') { ui.openExam?.({ examId: 'new' }); return }
                      ui.setArea(item.key)
                    }}
                  >
                    <AdminIcon name={item.icon} size={18} />
                    <span>{isArabic ? item.label : item.labelEn}</span>
                    {item.key === 'queue' && queueBadge > 0 && <span className="nka-railbadge">{queueBadge > 99 ? '99+' : queueBadge}</span>}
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
        </aside>"""
assert old_aside in s, "sidebar block not found"
s = s.replace(old_aside, new_aside)

# 5. new area renders
old_areas = """            {ui.area === 'calls' && <AreaErrorBoundary area='calls'><CallQueueArea /></AreaErrorBoundary>}"""
new_areas = """            {ui.area === 'calls' && <AreaErrorBoundary area='calls'><CallQueueArea /></AreaErrorBoundary>}
            {ui.area === 'queue' && <AreaErrorBoundary area='queue'><QueueArea /></AreaErrorBoundary>}
            {ui.area === 'sessionsList' && <AreaErrorBoundary area='sessionsList'><SessionsListArea /></AreaErrorBoundary>}"""
assert old_areas in s, "areas anchor not found"
s = s.replace(old_areas, new_areas)

# 6. mobile bottom nav -> five tabs + المزيد sheet
old_mobilenav = """      {!focusActive && (
      <nav className="nk-bottom-nav lg:hidden" aria-label="التنقل" data-tour="bottom-nav">
        {MOBILE_NAV.map((item) => (
          <button
            key={item.key}
            className={activeNav === item.key ? 'active' : ''}
            onClick={() => ui.setArea(item.key)}
            data-tour={item.key === 'students' ? 'nav-students' : item.key === 'homework' ? 'nav-homework' : item.key === 'reports' ? 'nav-reports' : undefined}
          >
            <Icon name={item.icon} size={20} />
            <span>{isArabic ? item.label : item.labelEn}</span>
          </button>
        ))}
      </nav>
      )}"""
new_mobilenav = """      {!focusActive && (
      <nav className="nk-bottom-nav lg:hidden nka" aria-label="التنقل" data-tour="bottom-nav" style={{ background: 'var(--nka-card, #fff)', borderTop: '1px solid var(--nka-line, #E9DFC9)' }}>
        <div className="nka-bottombar-inner" style={{ maxWidth: 430, margin: '0 auto' }}>
          {MOBILE_TABS.map((item) => (
            <button
              key={item.key}
              className={`nka-tab ${activeNav === item.key ? 'nka-active' : ''}`}
              onClick={() => ui.setArea(item.key)}
              data-tour={item.key === 'students' ? 'nav-students' : undefined}
            >
              <AdminIcon name={item.icon} size={21} />
              <span>{isArabic ? item.label : item.labelEn}</span>
              {item.key === 'queue' && queueBadge > 0 && <span className="nka-tabbadge">{queueBadge > 99 ? '99+' : queueBadge}</span>}
            </button>
          ))}
          <button
            className={`nka-tab ${MORE_KEYS.has(activeNav) ? 'nka-active' : ''}`}
            onClick={() => setMoreOpen(true)}
          >
            <AGrid size={21} />
            <span>{isArabic ? 'المزيد' : 'More'}</span>
          </button>
        </div>
      </nav>
      )}"""
assert old_mobilenav in s, "mobile nav block not found"
s = s.replace(old_mobilenav, new_mobilenav)

# 7. المزيد sheet markup — right after the mobile nav block
anchor = new_mobilenav
sheet = """
      {/* المزيد sheet (Part 1 §2): the low-frequency destinations, never a modal. */}
      {moreOpen && (
        <div
          className="lg:hidden"
          style={{ position: 'fixed', inset: 0, zIndex: 55, background: 'rgba(14,33,72,.38)', display: 'flex', alignItems: 'flex-end', justifyContent: 'center' }}
          onClick={() => setMoreOpen(false)}
        >
          <div
            className="nka"
            style={{ background: '#fff', borderRadius: '18px 18px 0 0', width: '100%', maxWidth: 430, padding: '10px 18px 26px' }}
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
"""
s = s.replace(anchor, anchor + sheet)

# 8. state + badge computation — inject near notifCenterOpen state
old_state = "  const [notifCenterOpen, setNotifCenterOpen] = useState(false)"
if old_state not in s:
    # find actual declaration
    m = re.search(r"const \[notifCenterOpen, setNotifCenterOpen\] = useState\(false\)", s)
    assert m, "notifCenterOpen state not found"
s = s.replace(
    "const [notifCenterOpen, setNotifCenterOpen] = useState(false)",
    "const [notifCenterOpen, setNotifCenterOpen] = useState(false)\n"
    "  // Part 1 §2 — الرسائل badge: the queue's pending count (never merged with\n"
    "  // any other number; §3.5). المزيد sheet state.\n"
    "  const [moreOpen, setMoreOpen] = useState(false)\n"
    "  const MORE_KEYS = new Set(['homework', 'exams', 'reports', 'calls', 'settings'])\n"
    "  const queueBadge = (ui.queue?.items || []).filter((_, i) => { const st = ui.queue?.status?.[i]; return !st || st === 'pending' }).length",
)

open(P, "w", encoding="utf-8").write(s)
print("AppShell rebuilt — chars:", len(s))
