#!/usr/bin/env python3
"""unslop pass 2 — explicit icon swaps (emoji slots → app line-icon set).
Every replacement must apply exactly `count` times or the run reports a MISS.
Line-indexed replacements for the identical empty divs."""
import re, os

SRC = '/home/z/my-project/frontend/src'
DONE, MISS = [], []

def rep(rel, old, new, count=1):
    path = os.path.join(SRC, rel)
    src = open(path, encoding='utf-8').read()
    n = src.count(old)
    if n != count:
        MISS.append(f'{rel}: expected {count} of {old[:60]!r}, found {n}')
        return
    src = src.replace(old, new)
    open(path, 'w', encoding='utf-8').write(src)
    DONE.append(f'{rel}: {old[:48]!r} → {new[:48]!r}')

def rep_lines(rel, lineno, old, new):
    """replace a substring that appears on a specific line only"""
    path = os.path.join(SRC, rel)
    lines = open(path, encoding='utf-8').read().splitlines(keepends=True)
    i = lineno - 1
    if old not in lines[i]:
        MISS.append(f'{rel}:{lineno}: {old[:50]!r} not on line')
        return
    lines[i] = lines[i].replace(old, new)
    open(path, 'w', encoding='utf-8').write(''.join(lines))
    DONE.append(f'{rel}:{lineno}: {old[:40]!r} → {new[:40]!r}')

def add_import(rel, imp):
    path = os.path.join(SRC, rel)
    src = open(path, encoding='utf-8').read()
    mod = imp.split('from ')[-1].strip().strip("'")
    if f"from '{mod}'" in src or f'from "{mod}"' in src:
        DONE.append(f'{rel}: import already present')
        return
    m = list(re.finditer(r'^import .*$', src, re.M))
    if m:
        last = m[-1]
        src = src[:last.end()] + '\n' + imp + src[last.end():]
    else:
        # no imports — put after the leading comment block
        lines = src.splitlines(keepends=True)
        k = 0
        while k < len(lines) and (lines[k].startswith(('/*', '*', ' *', '//', '/**')) or lines[k].strip().startswith('*') or lines[k].strip() == ''):
            k += 1
        src = ''.join(lines[:k]) + imp + '\n' + ''.join(lines[k:])
    open(path, 'w', encoding='utf-8').write(src)
    DONE.append(f'{rel}: +import')

# ── imports first ──
add_import('components/LeaderboardPanel.jsx', "import Icon from './icons'")
add_import('session/tabs/ReportTab.jsx', "import Icon from '../../components/icons'")
add_import('components/HistoryModal.jsx', "import Icon from './icons'")
add_import('context/ToastContext.jsx', "import Icon from '../components/icons'")
add_import('components/OfflineBanner.jsx', "import Icon from './icons'")
add_import('components/UndoSnackbar.jsx', "import Icon from './icons'")
add_import('components/SupportAccessBanner.jsx', "import Icon from './icons'")
add_import('components/AreaErrorBoundary.jsx', "import Icon from './icons'")
add_import('components/BrandingModal.jsx', "import Icon from './icons'")
add_import('components/Charts.jsx', "import Icon from './icons'")
add_import('pages/Onboarding.jsx', "import Icon from '../components/icons'")
add_import('pages/PublicHomeworkPage.jsx', "import Icon from '../components/icons'")
add_import('exams/PublicQRPage.jsx', "import Icon from '../components/icons'")
add_import('areas/SettingsArea.jsx', "import Icon from '../components/icons'")

# ── task 1: LeaderboardPanel ──
rep('components/LeaderboardPanel.jsx', "//    tied leaders both get 🥇), compact rows beyond, expandable to full list.",
    "//    tied leaders share the top medal), compact rows beyond, expandable to full list.")
rep('components/LeaderboardPanel.jsx', "const MEDALS = { 1: '🥇', 2: '🥈', 3: '🥉' }\n", "")
rep('components/LeaderboardPanel.jsx', '<span aria-hidden="true" className="text-lg leading-none">🏆</span>',
    '<Icon name="trophy" size={18} className="text-fg-muted" />')
rep('components/LeaderboardPanel.jsx', '<span className="nk-lb-medal" aria-hidden="true">{MEDALS[position] || `${position}.`}</span>',
    '<span className="nk-lb-medal" aria-hidden="true"><Icon name="medal" size={20} /></span>')

# ── session report podium ──
rep('session/tabs/ReportTab.jsx', "{['', '', ''][i]} {s.name}", "<Icon name=\"medal\" size={14} /> {s.name}")

# ── HistoryModal ──
rep('components/HistoryModal.jsx', "  const typeIcons = {\n    attendance: '📋',\n    homework: '📚',\n    points: '⭐',\n    warning: '🚨',\n    student_create: '👤',\n    student_delete: '🗑️',\n    session: '📝',\n    exam: '📊',\n    edit: '🔧',\n  }",
    "  const typeIcons = {\n    attendance: 'clipboard-list',\n    homework: 'book-open',\n    points: 'star',\n    warning: 'alert-circle',\n    student_create: 'user',\n    student_delete: 'trash-2',\n    session: 'pencil',\n    exam: 'bar-chart',\n    edit: 'wrench',\n  }")
rep('components/HistoryModal.jsx', "title='🕐 سجل العمليات'", "title='سجل العمليات'")
rep('components/HistoryModal.jsx', "<div className='text-3xl mb-2'>📋</div>",
    "<div className='mb-2 text-fg-muted'><Icon name=\"clipboard-list\" size={32} /></div>")
rep_lines('components/HistoryModal.jsx', 60, "{typeIcons[entry.type] || '🔧'}",
          "<Icon name={typeIcons[entry.type] || 'wrench'} size={16} />")
rep_lines('components/HistoryModal.jsx', 98, "{typeIcons[entry.type] || '🔧'}",
          "<Icon name={typeIcons[entry.type] || 'wrench'} size={16} />")

# ── ToastContext ──
rep('context/ToastContext.jsx', "const icons = { success: '✅', error: '❌', info: 'ℹ️', warning: '⚠️' }",
    "const icons = { success: 'check', error: 'x', info: 'info', warning: 'alert-circle' }")
rep('context/ToastContext.jsx', '<span>{icons[t.type]}</span>',
    '<span className="inline-flex align-middle"><Icon name={icons[t.type]} size={16} /></span>')

# ── OfflineBanner ──
rep('components/OfflineBanner.jsx', "icon = '⚠️'", "icon = 'alert-circle'")
rep('components/OfflineBanner.jsx', "icon = '🔄'", "icon = 'refresh-cw'")
rep('components/OfflineBanner.jsx', "icon = '📡'", "icon = 'clock'")
rep('components/OfflineBanner.jsx', '<span className="mr-2">{icon}</span>',
    '<span className="mr-2 inline-flex align-middle"><Icon name={icon} size={16} /></span>')

# ── UndoSnackbar ──
rep('components/UndoSnackbar.jsx', '<span className="text-emerald-300 text-sm">✅</span>',
    '<span className="text-emerald-300 inline-flex align-middle"><Icon name="check" size={15} /></span>')
rep('components/UndoSnackbar.jsx', '🕐 ({historyCount})',
    '<Icon name="clock" size={13} className="inline align-middle" /> ({historyCount})')

# ── SupportAccessBanner ──
rep('components/SupportAccessBanner.jsx', '<span className="text-xl shrink-0" aria-hidden>⚠️</span>',
    '<span className="shrink-0 inline-flex align-middle" aria-hidden><Icon name="alert-circle" size={18} /></span>')

# ── AreaErrorBoundary ──
rep('components/AreaErrorBoundary.jsx', '<div style={{ fontSize: 30, marginBottom: 8 }}>🛠️</div>',
    '<div style={{ marginBottom: 8, color: "var(--fg-muted)" }}><Icon name="wrench" size={30} /></div>')

# ── BrandingModal ──
rep('components/BrandingModal.jsx', 'title="🎨 هوية المساحة"', 'title="هوية المساحة"')
rep('components/BrandingModal.jsx', '<span className="text-3xl">📷</span>',
    '<span className="inline-flex text-fg-muted"><Icon name="camera" size={28} /></span>')

# ── Charts ──
rep('components/Charts.jsx', '<span className="text-2xl">📊</span>',
    '<span className="inline-flex align-middle text-fg-muted"><Icon name="bar-chart" size={26} /></span>')

# ── Onboarding personas ──
rep('pages/Onboarding.jsx', '<div className="text-4xl mb-2">👨‍🏫</div>',
    '<div className="mb-2 inline-flex"><Icon name="graduation-cap" size={34} /></div>')
rep('pages/Onboarding.jsx', '<div className="text-4xl mb-2">👨‍💼</div>',
    '<div className="mb-2 inline-flex"><Icon name="briefcase" size={34} /></div>')
rep('pages/Onboarding.jsx', '<span className="text-2xl">📷</span>',
    '<span className="inline-flex"><Icon name="camera" size={22} /></span>')
rep('pages/Onboarding.jsx', '<div className="text-5xl mb-3">🎉</div>',
    '<div className="mb-3 inline-flex"><Icon name="party-popper" size={40} /></div>')

# ── big empty-state icons (line-indexed: identical empty divs) ──
rep_lines('pages/PublicQRPage.jsx', 890, '<div style={errorIcon}></div>',
          '<div style={errorIcon}><Icon name="lock" size={44} /></div>')
rep_lines('pages/PublicQRPage.jsx', 904, '<div style={errorIcon}></div>',
          '<div style={errorIcon}><Icon name="alert-circle" size={44} /></div>')
rep_lines('exams/PublicQRPage.jsx', 598, '<div style={errorIcon}></div>',
          '<div style={errorIcon}><Icon name="lock" size={44} /></div>')
rep_lines('exams/PublicQRPage.jsx', 612, '<div style={errorIcon}></div>',
          '<div style={errorIcon}><Icon name="alert-circle" size={44} /></div>')
rep_lines('pages/PublicHomeworkPage.jsx', 190, '<div style={bigIcon}></div>',
          '<div style={bigIcon}><Icon name="lock" size={44} /></div>')
rep_lines('pages/PublicHomeworkPage.jsx', 201, '<div style={bigIcon}></div>',
          '<div style={bigIcon}><Icon name="alert-circle" size={44} /></div>')
rep_lines('pages/PublicHomeworkPage.jsx', 302, '<div style={bigIcon}></div>',
          '<div style={bigIcon}><Icon name="clipboard-list" size={44} /></div>')

# ── SettingsArea theme toggle glyph (swept ☀☾) ──
rep('areas/SettingsArea.jsx', "{isDark ? '' : ''}",
    '<Icon name={isDark ? "sun" : "moon"} size={15} className="inline align-middle" />')

# ── MessageQueueModal empty spans (💬 swept) ──
rep('components/MessageQueueModal.jsx', '<span aria-hidden="true"></span>\n', '', 2)

print(f'APPLIED {len(DONE)}:')
for d in DONE:
    print(' ✓', d)
if MISS:
    print(f'\nMISSED {len(MISS)}:')
    for m in MISS:
        print(' ✗', m)
