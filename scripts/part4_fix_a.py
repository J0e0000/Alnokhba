#!/usr/bin/env python3
"""Part 4 (language and wording audit) — fixes at the source, app files.
Wording/numerals/date/translation only; no logic, data, routes or auth."""
import re

def patch(path, pairs, required=True):
    s = open(path, encoding='utf-8').read()
    for old, new in pairs:
        if old not in s:
            if required:
                print(f"MISS in {path}: {old[:60]!r}")
            continue
        s = s.replace(old, new)
    open(path, 'w', encoding='utf-8').write(s)
    print("patched", path)

# ── helpers.js: shared 12-hour lesson-time formatter (both languages) ──────
s = open('src/lib/helpers.js', encoding='utf-8').read()
if 'export function formatLessonTime' not in s:
    s += '''
/**
 * Part 4 (language audit): lesson times as «4:30 م» (AR) / "4:30 PM" (EN) —
 * 12-hour, no seconds, Latin digits. Accepts "HH:MM", "HH:MM:SS" or an ISO
 * stamp; returns '' for anything unparsable so callers can drop the segment.
 */
export function formatLessonTime(value, isArabic = true) {
  if (!value) return ''
  const m = /^([01]?\\d|2[0-3]):([0-5]\\d)/.exec(String(value).trim())
  let h, min
  if (m) { h = Number(m[1]); min = Number(m[2]) }
  else {
    const d = new Date(value)
    if (Number.isNaN(d.getTime())) return ''
    h = d.getHours(); min = d.getMinutes()
  }
  const period = isArabic ? (h < 12 ? 'ص' : 'م') : (h < 12 ? 'AM' : 'PM')
  const h12 = h % 12 === 0 ? 12 : h % 12
  return `${h12}:${String(min).padStart(2, '0')} ${period}`
}
'''
    open('src/lib/helpers.js', 'w', encoding='utf-8').write(s)
    print("helpers: formatLessonTime added")

# ── i18n.js: EN translations for the configurable rank tier titles ─────────
s = open('src/lib/i18n.js', encoding='utf-8').read()
if 'RANK_TITLES_EN' not in s:
    s = s.replace("export const WEEKDAY_KEYS =",
"""// Part 4 item 1: rank tiers are teacher-configurable data (Settings); EN
// mode translates the known default titles and falls back to the raw value.
const RANK_TITLES_EN = {
  'مبتدئ': 'Beginner',
  'مجتهد': 'Diligent',
  'متفوق': 'Outstanding',
  'متميز': 'Distinguished',
  'نشيط': 'Active',
  'ممتاز': 'Excellent',
}
export function translateRankTitle(title, isArabic = true) {
  if (isArabic || !title) return title
  return RANK_TITLES_EN[String(title).trim()] || title
}

export const WEEKDAY_KEYS =""")
    open('src/lib/i18n.js', 'w', encoding='utf-8').write(s)
    print("i18n: rank title EN map added")

# ── AppShell.jsx ────────────────────────────────────────────────────────────
patch('src/shell/AppShell.jsx', [
    ("""              title={isDark ? 'الوضع الفاتح' : 'الوضع الليلي'}
              aria-label={isDark ? 'Switch to light mode' : 'Switch to dark mode'}""",
     """              title={isArabic ? (isDark ? 'الوضع الفاتح' : 'الوضع الليلي') : (isDark ? 'Light mode' : 'Dark mode')}
              aria-label={isArabic ? (isDark ? 'الوضع الفاتح' : 'الوضع الليلي') : (isDark ? 'Switch to light mode' : 'Switch to dark mode')}"""),
    ("'لوحة المدرس'", "'لوحة المدرّس'"),
    ("{ key: 'calls', label: 'الاتصالات', labelEn: 'Calls', icon: 'layers' }",
     "{ key: 'calls', label: 'المكالمات', labelEn: 'Calls', icon: 'layers' }"),
])

# ── StudentsArea.jsx ────────────────────────────────────────────────────────
s = open('src/areas/StudentsArea.jsx', encoding='utf-8').read()
s = s.replace('لائحة المتصدرين', 'قائمة المتصدرين')
s = s.replace('كروت QR', 'بطاقات QR')
s = s.replace("'إضافة عدة طلاب'", "'إضافة طلاب دفعة واحدة'")
s = s.replace("'إضافة عدة طلاب للمجموعة'", "'إضافة طلاب دفعة واحدة للمجموعة'")
s = s.replace('بلا رقم متاح', 'لا يوجد رقم')
s = re.sub(r"(\+\s*)\{isArabic \? 'طالب جديد'", r"\1{isArabic ? 'طالب جديد'", s)  # no leading-space variant matched — safe no-op
open('src/areas/StudentsArea.jsx', 'w', encoding='utf-8').write(s)
print("patched StudentsArea")

# ── LeaderboardPanel.jsx ────────────────────────────────────────────────────
patch('src/components/LeaderboardPanel.jsx', [
    ("'لائحة المتصدرين'", "'قائمة المتصدرين'"),
    ("{getStudentRank(s.points || 0, ranks)}", "{translateRankTitle(getStudentRank(s.points || 0, ranks), isArabic)}"),
], required=True)
s = open('src/components/LeaderboardPanel.jsx', encoding='utf-8').read()
if 'translateRankTitle' in s and "from '../lib/i18n'" in s and 'translateRankTitle }' not in s:
    s = s.replace("from '../lib/i18n'", ", translateRankTitle } from '../lib/i18n'", 1) if False else s
open('src/components/LeaderboardPanel.jsx', 'w', encoding='utf-8').write(s)

# ensure the import exists
s = open('src/components/LeaderboardPanel.jsx', encoding='utf-8').read()
if 'translateRankTitle' in s and 'import' in s and "translateRankTitle," not in s and "translateRankTitle }" not in s:
    m = re.search(r"import \{([^}]*)\} from '\.\./lib/i18n'", s)
    if m:
        s = s.replace(m.group(0), "import {" + m.group(1) + ", translateRankTitle } from '../lib/i18n'")
        open('src/components/LeaderboardPanel.jsx', 'w', encoding='utf-8').write(s)
        print("LeaderboardPanel: import fixed")

print("part A done")
