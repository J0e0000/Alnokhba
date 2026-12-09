// دوال مساعدة مشتركة — نفس منطق النسخة الأصلية بالظبط

export const STAGE_CATEGORIES = ['ابتدائي', 'إعدادي', 'ثانوي']

export const GRADES_BY_STAGE = {
  'ابتدائي': ['الأول الابتدائي', 'الثاني الابتدائي'],
  'إعدادي': ['الأول الإعدادي', 'الثاني الإعدادي', 'الثالث الإعدادي'],
  'ثانوي': ['الأول الثانوي', 'الثاني الثانوي', 'الثالث الثانوي'],
}

export const CORE_GRADE_OPTIONS = Object.values(GRADES_BY_STAGE).flat()

// ─── Stage normalization (student-creation UX round) ─────────────────────────
// Legacy data is dirty: students.stage / group_meta.stage can hold a full
// grade ("الثالث الإعدادي"), a bare category ("ثانوي"), or free text.
// All stage/group compatibility checks go through CATEGORY matching so both
// shapes compare correctly without any DB migration.

/**
 * Map any stored stage value to its category (ابتدائي | إعدادي | ثانوي).
 * Tolerates hamza-less spellings (اعدادي) and legacy free text. Returns ''
 * for empty/unrecognizable values.
 */
export function stageCategoryOf(stage) {
  const s = String(stage || '').trim()
  if (!s) return ''
  for (const cat of STAGE_CATEGORIES) if (s.includes(cat)) return cat
  if (/اعدادي/.test(s)) return 'إعدادي'
  if (/ابتدائي/.test(s)) return 'ابتدائي'
  if (/ثانوي/.test(s)) return 'ثانوي'
  return ''
}

/**
 * Complementary check used everywhere a student stage meets a group stage:
 * empty on either side = compatible (no information to conflict).
 */
export function isStageCompatible(studentStage, groupStage) {
  const a = stageCategoryOf(studentStage)
  const b = stageCategoryOf(groupStage)
  return !a || !b || a === b
}

/** Canonical grade list (ordered) for selects; falls back safely. */
export const ALL_GRADE_OPTIONS = CORE_GRADE_OPTIONS

// ─── Multi-group enrollment (students.extra_groups text[]) ───────────────────
// group_name stays the PRIMARY group; extra_groups holds additional names.
// Every student-membership check in the app goes through these helpers so a
// student appears in all their groups (sessions, homework, exams, reports)
// even when the column itself is absent (undefined → primary group only).

/** Additional group names of a student (tolerates a missing/dirty column). */
export function studentExtraGroups(student) {
  if (!Array.isArray(student?.extra_groups)) return []
  return student.extra_groups.filter((g) => typeof g === 'string' && g.trim())
}

/** All group names of a student — primary first, deduped, order-stable. */
export function studentAllGroups(student) {
  const primary = student?.group_name || ''
  const out = primary ? [primary] : []
  for (const g of studentExtraGroups(student)) {
    if (!out.includes(g)) out.push(g)
  }
  return out
}

/** Does this student belong to the given group? (any of their groups) */
export function studentInGroup(student, groupName) {
  return !!groupName && studentAllGroups(student).includes(groupName)
}

/** First canonical grade of a category, or '' when unknown. */
export function firstGradeOfCategory(category) {
  return GRADES_BY_STAGE[category]?.[0] || ''
}

export function generateStudentCode() {
  return 'F-' + Math.floor(10000 + Math.random() * 90000)
}

export function normalizeArabicDigits(value) {
  return String(value || '').replace(/[٠-٩]/g, (digit) => String('٠١٢٣٤٥٦٧٨٩'.indexOf(digit)))
}

/**
 * Normalize an Egyptian mobile number to WhatsApp international digits.
 * Valid output is exactly 12 digits: 20 + Egyptian mobile number.
 * Examples: 01012345678 -> 201012345678; +201012345678 -> 201012345678.
 */
export function normalizeEgyptianPhone(phone) {
  let raw = normalizeArabicDigits(phone).trim().replace(/\D/g, '')
  if (raw.startsWith('00')) raw = raw.slice(2)
  if (/^201[0125]\d{8}$/.test(raw)) return raw
  if (/^01[0125]\d{8}$/.test(raw)) return `20${raw.slice(1)}`
  return ''
}

export function sanitizePhone(phone) {
  return normalizeEgyptianPhone(phone)
}

export function getWhatsAppPhoneDigits(phone) {
  return normalizeEgyptianPhone(phone)
}

export function formatWhatsAppPhone(phone) {
  const normalized = normalizeEgyptianPhone(phone)
  return normalized ? `+${normalized}` : ''
}

export function isValidPhone(phone) {
  return Boolean(normalizeEgyptianPhone(phone))
}

// ═══════════════════════════════════════════════════════════════════════════
// FLEXIBLE CONTACTS (migration 068): every student can carry up to TWO
// phones — their own (students.phone) and a guardian's (students.parent_phone).
// Either one alone is valid; the pair is rejected ONLY when both are empty
// (enforced in StudentModal / validateBulkRows — never by a table-wide CHECK,
// so legacy rows with no phone at all stay untouched). Wherever the system
// needs a contact number (WhatsApp send paths, calling queue, copy phones),
// resolveContactPhone picks the available one intelligently:
//   1. preferred='student' → student phone first, guardian as fallback
//   2. preferred='parent'  → guardian phone first, student as fallback
//   3. preferred='auto' (default) → whichever exists (student wins ties)
// ═══════════════════════════════════════════════════════════════════════════

/**
 * Pick the best available contact number for a student.
 * @param {{ phone?: string|null, parent_phone?: string|null }} student
 * @param {'auto'|'student'|'parent'} [preferred]
 * @returns {{ phone: string, kind: 'student'|'parent' }|null} normalized
 *   international digits (20XXXXXXXXXX) + which number was used.
 */
export function resolveContactPhone(student, preferred = 'auto') {
  const studentPhone = normalizeEgyptianPhone(student?.phone)
  const parentPhone = normalizeEgyptianPhone(student?.parent_phone)
  if (preferred === 'parent') {
    if (parentPhone) return { phone: parentPhone, kind: 'parent' }
    if (studentPhone) return { phone: studentPhone, kind: 'student' }
    return null
  }
  if (studentPhone) return { phone: studentPhone, kind: 'student' }
  if (parentPhone) return { phone: parentPhone, kind: 'parent' }
  return null
}

/** True when the student has at least ONE usable contact number. */
export function hasAnyContact(student) {
  return Boolean(resolveContactPhone(student))
}

/**
 * Validate a (studentPhone, guardianPhone) pair for save:
 * each present number must be a valid Egyptian mobile; the pair fails ONLY
 * when both are empty. Returned keys: 'contact' | 'phone' | 'parent_phone'.
 */
export function validateContactPair(studentPhone, parentPhone) {
  const errs = {}
  const s = String(studentPhone || '').trim()
  const g = String(parentPhone || '').trim()
  if (!s && !g) {
    errs.contact = 'أدخل رقمًا واحدًا على الأقل — رقم الطالب أو رقم ولي الأمر'
    return errs
  }
  if (s && !isValidPhone(s)) errs.phone = 'رقم الطالب غير صحيح'
  if (g && !isValidPhone(g)) errs.parent_phone = 'رقم ولي الأمر غير صحيح'
  return errs
}

/** Human label for which contact number is in use (queue chips, etc.). */
export function contactKindLabel(kind, isArabic = true) {
  if (kind === 'student') return isArabic ? 'رقم الطالب' : 'Student phone'
  if (kind === 'parent') return isArabic ? 'ولي الأمر' : 'Guardian'
  return isArabic ? 'رقم متاح' : 'Available'
}

/**
 * Detect iOS Safari (iPhone / iPad / iPod, plus iPadOS 13+ which reports a
 * desktop Mac UA but keeps touch points). Used by the student portal to show
 * the correct "Add to Home Screen" push-notification guidance.
 *
 * FIX (Round 12 regression — the student-portal crash on every iPhone):
 * PublicQRPage.jsx called isIOSBrowser() inside a render branch guarded by
 * `typeof Notification === 'undefined'` — a branch ONLY taken on iOS Safari
 * browser tabs (Apple exposes Notification to installed Home-Screen web
 * apps). The function did not exist in the bundle, so every iPhone opening
 * a /qr/:token link threw `ReferenceError: Can't find variable:
 * isIOSBrowser` during React render and fell into the error boundary
 * ("حدثت مشكلة بسيطة"), while Android/desktop never executed the branch and
 * looked fine. It must stay exported from helpers.js and imported by every
 * caller (guarded by tests/ios-render-check.cjs).
 */
export function isIOSBrowser() {
  if (typeof navigator === 'undefined') return false
  const ua = String(navigator.userAgent || '')
  const platform = String(navigator.platform || '')
  const touchPoints = Number(navigator.maxTouchPoints || 0)
  if (/iPad|iPhone|iPod/.test(ua)) return true
  // iPadOS 13+ masquerades as desktop macOS Safari: Mac platform + real touch
  return platform === 'MacIntel' && touchPoints > 1
}

export function getStudentRank(points, ranks) {
  // FIX (portal crash): ranks can arrive malformed from the portal RPC
  // (non-array, or an array holding null/empty rows) — the old code read
  // ranks[0].title directly and threw, which crashed the whole student
  // portal into the error-boundary screen. Filter to valid rows first;
  // behavior for well-formed rank arrays is unchanged.
  if (!Array.isArray(ranks)) return ''
  const safeRanks = ranks.filter((r) => r && typeof r === 'object')
  if (safeRanks.length === 0) return ''
  let title = safeRanks[0].title
  for (const r of safeRanks) { if (points >= r.min) title = r.title }
  return title
}

export function getStudentRankPosition(studentId, allStudents) {
  const sorted = [...allStudents].sort((a, b) => b.points - a.points)
  const index = sorted.findIndex((s) => s.id === studentId)
  return index !== -1 ? index + 1 : '-'
}

// ═══════════════════════════════════════════════════════════════════════════
// الامتحانات المنفصلة — سلم التقديرات
// التقييمات نسب مئوية من الدرجة النهائية (ممتاز من 80 يعني 80% فأكثر —
// 80 من 100 أو 40 من 50). المدرس يعدل الأسماء والحدود والعدد بحرية؛
// المقيّم الأول (من الأعلى) تحققه نسبة الطالب هو تقديره، وآخر صف هو
// الشامل دائمًا (min: 0) فلا يوجد طالب بدون تقدير.
// ═══════════════════════════════════════════════════════════════════════════
export const DEFAULT_GRADE_SCALE = [
  { name: 'ممتاز', min: 80 },
  { name: 'جيد', min: 70 },
  { name: 'مقبول', min: 60 },
  { name: 'ضعيف', min: 0 },
]

export function normalizeGradeScale(scale) {
  if (!Array.isArray(scale)) return [...DEFAULT_GRADE_SCALE]
  const rows = scale
    .filter((g) => g && typeof g === 'object' && String(g.name || '').trim())
    .map((g) => ({ name: String(g.name).trim().slice(0, 40), min: Math.max(0, Math.min(100, Number(g.min) || 0)) }))
  if (!rows.length) return [...DEFAULT_GRADE_SCALE]
  // تنازلي بالحد الأدنى + إزالة التكرار الكامل — أول تطابق هو التقدير
  const seen = new Set()
  const deduped = []
  for (const g of [...rows].sort((a, b) => b.min - a.min)) {
    const key = `${g.name}::${g.min}`
    if (seen.has(key)) continue
    seen.add(key)
    deduped.push(g)
  }
  return deduped
}

export function gradeOf(score, maxScore, scale) {
  const safeScale = normalizeGradeScale(scale)
  const max = Number(maxScore)
  const pct = Number.isFinite(max) && max > 0 ? (Number(score) || 0) / max * 100 : 0
  for (const g of safeScale) { if (pct >= g.min) return g.name }
  return safeScale[safeScale.length - 1]?.name || ''
}

// طالب فيه تراجع أكاديمي: آخر امتحانين والنسبة نزلت 15% أو أكتر
export function checkAcademicWarning(exams) {
  if (!exams || exams.length < 2) return false
  const last = exams[exams.length - 1]
  const prev = exams[exams.length - 2]
  const lastSections = Object.keys(last.section_scores || {}).length
  const prevSections = Object.keys(prev.section_scores || {}).length
  if (lastSections === 0 || prevSections === 0) return false
  const lastPct = (last.total_score / (last.max_score_per_section * lastSections)) * 100
  const prevPct = (prev.total_score / (prev.max_score_per_section * prevSections)) * 100
  return (prevPct - lastPct) >= 15
}

export function parseTemplate(templateStr, student, ranks, extraValues = {}) {
  const values = {
    studentName: student?.name || '',
    rank: getStudentRank(student?.points, ranks),
    stage: student?.stage || '',
    group: student?.group_name || '',
    ...extraValues,
  }
  return Object.entries(values).reduce(
    (message, [key, value]) => message.replace(new RegExp(`\\{${key}\\}`, 'g'), String(value ?? '')),
    templateStr || '',
  )
}

// ─────────────────────────────────────────────────────────────────────────────
// iOS-safe WhatsApp handoff (Round 4)
//
// Why this exists: iOS Safari (and Chrome/Edge on iPhone, which all use
// WebKit) silently drops JS-initiated WhatsApp navigation in three ways:
//   1. window.open() after any `await` — the user gesture is expired, the
//      popup blocker returns null and nothing opens.
//   2. Re-opening a NAMED window (window.open(url, 'nokhba_whatsapp')) — iOS
//      does not reliably re-navigate an existing named tab, so every send
//      after the first is a silent no-op.
//   3. The api.whatsapp.com/send host — often lands on the WhatsApp web
//      landing page instead of opening the app. wa.me is the official
//      universal link iOS opens directly into WhatsApp.
//
// The layered strategy below tries the automatic methods, and EVERY send
// also publishes the prepared link to the WhatsAppHandoffBar, which renders
// a REAL <a href> the user taps. A tapped link is browser-native navigation:
// popup blockers never apply and iOS always opens WhatsApp.
// ─────────────────────────────────────────────────────────────────────────────

const whatsappHandoffListeners = new Set()
let whatsappHandoffSeq = 0

/**
 * Subscribe to prepared WhatsApp handoffs (used by WhatsAppHandoffBar).
 * @param {(event: {id:number, waUrl:string, message:string, caption:string}) => void} listener
 * @returns {() => void} unsubscribe
 */
export function subscribeWhatsAppHandoff(listener) {
  whatsappHandoffListeners.add(listener)
  return () => { whatsappHandoffListeners.delete(listener) }
}

/**
 * Publish a prepared WhatsApp handoff so the global bar can render a
 * guaranteed, tappable wa.me link. Call this on EVERY send attempt.
 */
export function showWhatsAppHandoff(waUrl, meta = {}) {
  if (!waUrl) return
  whatsappHandoffSeq += 1
  const event = {
    id: whatsappHandoffSeq,
    waUrl,
    message: String(meta.message || ''),
    caption: String(meta.caption || ''),
    at: Date.now(),
  }
  whatsappHandoffListeners.forEach((listener) => {
    try { listener(event) } catch { /* listener errors must never break sends */ }
  })
}

/**
 * Touch devices (iPhone / iPad / Android). The blank reserved-window trick
 * that helps desktop popup blockers silently fails here, so we skip it.
 */
export function isHandheldBrowser() {
  try {
    const ua = navigator.userAgent || ''
    const isIOS = /iPad|iPhone|iPod/.test(ua) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1)
    const coarsePointer = window.matchMedia?.('(pointer: coarse)')?.matches
    return Boolean(isIOS || coarsePointer)
  } catch { return false }
}

/**
 * Build the canonical wa.me universal link. Works on iPhone (opens the app
 * directly), Android, and desktop. Returns '' when phone/message are invalid.
 */
export function buildWhatsAppUrl(phone, message) {
  const digits = getWhatsAppPhoneDigits(phone)
  if (!digits || !message) return ''
  return `https://wa.me/${digits}?text=${encodeURIComponent(message)}`
}

let whatsappWindowHandle = null

// Round 7 (honest toasts): the last automatic handoff outcome, so callers can
// tell the teacher WHEN the guaranteed path is the tappable handoff bar. On
// iPhone an async report flow (fetch → build → send) can exhaust the user
// gesture, so window.open/anchor-click silently fail and ONLY the bar's real
// <a> link opens WhatsApp — the old code still toasted "تم الإرسال" which
// looked like a lie. `needsTap` is true exactly when the caller should say
// "اضغط زر فتح واتساب" instead of "تم الإرسال".
let lastHandoffInfo = { method: '', ok: false, needsTap: false }

/**
 * Inspect how the LAST sendWhatsApp/sendReportWhatsApp call handed off.
 * @returns {{ method: string, ok: boolean, needsTap: boolean }}
 */
export function lastWhatsAppHandoffInfo() {
  return { ...lastHandoffInfo }
}

function recordHandoff(ok, method) {
  lastHandoffInfo = {
    method: method || '',
    ok: Boolean(ok),
    // The anchor-click layer is programmatic navigation — desktop browsers
    // usually allow it, but iPhone/Android popup blockers drop it whenever
    // the user gesture is gone (async flows). Only trust it on desktop.
    needsTap: !ok || (method === 'anchor_click' && isHandheldBrowser()),
  }
}

/**
 * Layered WhatsApp handoff. Order:
 *   1. Navigate the window handle we kept from a previous window.open —
 *      the opener may navigate its own popup (allowed cross-origin).
 *   2. window.open(url, '_blank') — works when still inside the user
 *      gesture (sync click handler). No named window: iOS drops those.
 *   3. Programmatic click on a real <a target="_blank"> element.
 * When every automatic layer is blocked, the WhatsAppHandoffBar (a real
 * link the user taps) is the guaranteed path.
 * @returns {{ ok: boolean, method: string }}
 */
export function openWhatsAppUrl(url) {
  if (!url) { recordHandoff(false, 'no_url'); return { ok: false, method: 'no_url' } }
  try {
    if (whatsappWindowHandle && !whatsappWindowHandle.closed) {
      whatsappWindowHandle.location.href = url
      try { whatsappWindowHandle.focus?.() } catch { /* focus is best-effort */ }
      recordHandoff(true, 'reused_window')
      return { ok: true, method: 'reused_window' }
    }
  } catch { whatsappWindowHandle = null /* handle went stale/cross-origin-blocked */ }
  try {
    const win = window.open(url, '_blank')
    if (win && !win.closed) {
      whatsappWindowHandle = win
      try { win.focus?.() } catch { /* focus is best-effort */ }
      recordHandoff(true, 'window_open')
      return { ok: true, method: 'window_open' }
    }
  } catch { /* popup blocked — try the anchor layer */ }
  try {
    const anchor = document.createElement('a')
    anchor.href = url
    anchor.target = '_blank'
    anchor.rel = 'noopener noreferrer'
    anchor.style.display = 'none'
    document.body.appendChild(anchor)
    anchor.click()
    anchor.remove()
    recordHandoff(true, 'anchor_click')
    return { ok: true, method: 'anchor_click' }
  } catch { /* every automatic layer failed — the handoff bar covers it */ }
  recordHandoff(false, 'blocked')
  return { ok: false, method: 'blocked' }
}

export function sendWhatsApp(phone, message) {
  const url = buildWhatsAppUrl(phone, message)
  if (!url) { recordHandoff(false, 'invalid_input'); return false }
  // Always surface the guaranteed fallback link (real <a> in the handoff bar)
  // BEFORE attempting the automatic handoff — iOS can report success while
  // nothing actually opens.
  showWhatsAppHandoff(url, { message })
  return openWhatsAppUrl(url).ok
}

export function closeReusableWhatsAppWindow() {
  try { whatsappWindowHandle?.close?.() } catch { /* already closed */ }
  whatsappWindowHandle = null
}

// --- Bilingual grade / stage labels (QA 2026-12) ---
// Stored values stay Arabic (they are the data and the keys everywhere);
// this is display-only so English mode never shows an Arabic grade name.
export const STAGE_CATEGORY_EN = {
  'ابتدائي': 'Primary',
  'إعدادي': 'Preparatory',
  'ثانوي': 'Secondary',
}

export const GRADE_EN = {
  'الأول الابتدائي': 'Primary 1',
  'الثاني الابتدائي': 'Primary 2',
  'الأول الإعدادي': 'Preparatory 1',
  'الثاني الإعدادي': 'Preparatory 2',
  'الثالث الإعدادي': 'Preparatory 3',
  'الأول الثانوي': 'Secondary 1',
  'الثاني الثانوي': 'Secondary 2',
  'الثالث الثانوي': 'Secondary 3',
}

/** Display label for a grade ("الثالث الإعدادي") or a stage ("إعدادي"). */
export function gradeLabel(value, isArabic = true) {
  const s = String(value || '').trim()
  if (!s || isArabic) return s
  return GRADE_EN[s] || STAGE_CATEGORY_EN[s] || s
}

/** Display label for a stage CATEGORY (filter chips / selects). */
export function stageCategoryLabel(category, isArabic = true) {
  if (!category) return ''
  if (isArabic) return category
  return STAGE_CATEGORY_EN[category] || category
}

/**
 * Part 4 (language audit): lesson times as «4:30 م» (AR) / "4:30 PM" (EN) —
 * 12-hour, no seconds, Latin digits. Accepts "HH:MM", "HH:MM:SS" or an ISO
 * stamp; returns '' for anything unparsable so callers can drop the segment.
 */
export function formatLessonTime(value, isArabic = true) {
  if (!value) return ''
  const m = /^([01]?\d|2[0-3]):([0-5]\d)/.exec(String(value).trim())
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
