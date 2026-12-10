/**
 * Student QR CARDS — printable card + A4 sheet composer (Task 68).
 * ─────────────────────────────────────────────────────────────────────────
 * DESIGN v6 (review round 7 — owner spec, relay note #8): polish pass.
 *   FRONT = the mark + النخبة wordmark drawn DIRECTLY on the gradient in the
 *           style's accent color (no white box), student NAME, F-code over a
 *           thin accent line, stage/group — all measured and centered
 *           VERTICALLY as one balanced block (even margins; the name takes
 *           more size when there is room, wraps when long).
 *   BACK  = the QR in a white rounded tile + the tagline
 *           «النخبة · إدارة الحصص الذكية», the block centered vertically.
 *   BLANK STOCK = same balance: lockup + three dashed write-in rows, and a
 *           centered dashed QR tile on the back.
 * Five selectable styles — درع النخبة (owner choice 2026-12-10, DEFAULT) plus
 * the four gradients A Midnight Blue, B Ivory Gold, C Emerald Night,
 * D Sunset Violet — chosen in the cards modal and persisted per device;
 * getSavedCardStyle() drives every print path that doesn't pass an explicit
 * style (note #31-2: the choice must drive EVERY path).
 *
 * PDF PAGE ORDER (owner request 2026-12-10 — duplex sheets): the PDF is
 * composed SHEET BY SHEET — page 1 = the FRONTS of batch 1, page 2 = the
 * BACKS OF THOSE SAME CARDS, page 3 = fronts of batch 2, page 4 = their
 * backs, and so on. Printed double-sided (flip on the long edge) every back
 * lands exactly behind its front — fronts and backs never mix on one sheet.
 * (pdfinfo verified: 16 cards → 4 pages, fronts/backs interleaved per sheet.)
 *
 * CORNERS (note #25-2): JPEG has no alpha — transparent canvas corners
 * rasterize BLACK. The canvas is filled WHITE first → paper-white corners.
 *
 * QR (note #25 + #31): dot matrix painted on a 3× offscreen canvas and
 * downscaled (at-size dots turn mushy through JPEG), radius 0.50 so dots
 * touch (0.46 gaps failed decode at some sampling scales). Verified: the A4
 * PDF raster decodes the exact portal URL with jsQR and OpenCV.
 */
const getOrCreateStudentToken = async () => 'demo1a2b3c4d5e6f7a8b'
const buildStudentQRLink = (token) => `https://al-nokhbba.vercel.app/qr/${token}`

// ISO ID-1 in mm — do not change without changing the composer geometry.
export const CARD_W_MM = 85.6
export const CARD_H_MM = 53.98

// Canvas scale: 12 px per mm, rendered at 1.2× ≈ 366 DPI at print size.
const PX_PER_MM = 12
const CARD_W_PX = Math.round(CARD_W_MM * PX_PER_MM) // 1027
const CARD_H_PX = Math.round(CARD_H_MM * PX_PER_MM) // 648

const NAVY = '#0B1F3A' // QR dot color on every style — scanner-safe contrast
const QR_PANEL_BG = '#FFFFFF'
const FONT = 'Cairo'
const MONO = `'DM Mono','JetBrains Mono',ui-monospace,SFMono-Regular,Menlo,Consolas,monospace`
const LOGO_URL = '/nokhba-mark.svg'

/* ── SELECTABLE GRADIENT STYLES (notes #30/#32: four, default B) ─────────── */
export const CARD_STYLES = {
  'midnight-blue': {
    id: 'midnight-blue',
    label: 'أ — أزرق منتصف الليل',
    swatch: ['#0B1F47', '#2E6BC9'],
    gradient: ['#0B1F47', '#163C86', '#2E6BC9'],
    accent: '#FFC95C',
    nameColor: '#FFFFFF',
    codeColor: '#FFE3A0',
    border: 'rgba(255,255,255,.28)',
    sub: 'rgba(255,255,255,.62)',
  },
  'ivory-gold': {
    id: 'ivory-gold',
    label: 'ب — عاجي/ذهبي',
    swatch: ['#FBFAF6', '#E9D8A6'],
    gradient: ['#FCFBF7', '#F4E9CF', '#E7D39B'],
    accent: '#0B1F3A',
    nameColor: '#0B1F3A',
    codeColor: '#8A6A1C',
    border: 'rgba(20,45,98,.18)',
    sub: 'rgba(20,45,98,.5)',
  },
  'emerald-night': {
    id: 'emerald-night',
    label: 'ج — زمردي ليلي',
    swatch: ['#06231C', '#1E8A6A'],
    gradient: ['#051E18', '#0E4D3C', '#1E8A6A'],
    accent: '#E9D8A6',
    nameColor: '#F6F3E7',
    codeColor: '#F2E6B8',
    border: 'rgba(255,255,255,.25)',
    sub: 'rgba(255,255,255,.6)',
  },
  'sunset-violet': {
    id: 'sunset-violet',
    label: 'د — بنفسجي الغروب',
    swatch: ['#1E1B4B', '#DB2777'],
    gradient: ['#1E1B4B', '#6D28D9', '#DB2777'],
    accent: '#FCD34D',
    nameColor: '#FFFFFF',
    codeColor: '#FFE9F5',
    border: 'rgba(255,255,255,.28)',
    sub: 'rgba(255,255,255,.62)',
  },
  // درع النخبة (owner choice 2026-12-10 — showcase v6, Canva Crest/Shield):
  // flat cream face, navy shield with gold rim carrying the diamond +
  // wordmark, white data chips under the name, QR in a shield-cut tile with
  // a gold base. kind:'shield' routes the four painters to the dedicated
  // shield layout below — the gradient painters stay untouched.
  'nokhba-shield': {
    id: 'nokhba-shield',
    label: 'درع النخبة — التصميم الجديد',
    kind: 'shield',
    swatch: ['#0B1F3A', '#C9A24B'],
    flat: '#F6F1E4',
    accent: '#C9A24B',
    nameColor: '#0B1F3A',
    codeColor: '#7A5B16',
    chipline: '#E4DCC6',
    border: 'rgba(201,162,75,.55)',
    sub: '#8A8471',
  },
}

export const DEFAULT_CARD_STYLE = 'nokhba-shield' // owner choice 2026-12-10

// v2 storage key: the owner picked درع النخبة as THE design, so any old
// saved choice under the v1 key is intentionally re-baselined to the new
// default instead of silently keeping a pre-shield style on old devices.
const STYLE_LS_KEY = 'alnokhba_card_style_v2'

export function normalizeCardStyle(style) {
  return CARD_STYLES[style] ? style : DEFAULT_CARD_STYLE
}

/** The teacher's persisted style choice — used by EVERY print path that is
 * not given an explicit style (QR-modal single card, etc.). */
export function getSavedCardStyle() {
  try { return normalizeCardStyle(localStorage.getItem(STYLE_LS_KEY)) } catch { return DEFAULT_CARD_STYLE }
}

export function saveCardStyle(style) {
  const id = normalizeCardStyle(style)
  try { localStorage.setItem(STYLE_LS_KEY, id) } catch { /* private mode */ }
  return id
}

function roundRectPath(ctx, x, y, w, h, r) {
  const rr = Math.min(r, w / 2, h / 2)
  ctx.beginPath()
  ctx.moveTo(x + rr, y)
  ctx.arcTo(x + w, y, x + w, y + h, rr)
  ctx.arcTo(x + w, y + h, x, y + h, rr)
  ctx.arcTo(x, y + h, x, y, rr)
  ctx.arcTo(x, y, x + w, y, rr)
  ctx.closePath()
}

const loadFonts = (() => {
  let done = null
  return () => {
    if (!done) {
      const faces = [
        '300 22px Cairo', '400 20px Cairo', '600 22px Cairo', '700 18px Cairo', '700 19px Cairo',
        '700 22px Cairo', '700 27px Cairo', '800 30px Cairo', '800 46px Cairo', '800 58px Cairo',
        '900 32px Cairo', '900 44px Cairo', '900 60px Cairo', '900 66px Cairo',
      ]
      done = Promise.all(faces.map((f) => document.fonts.load(f, 'النخبة').catch(() => undefined)))
    }
    return done
  }
})()

const loadLogo = (() => {
  let done = null
  return () => {
    if (!done) {
      done = new Promise((resolve) => {
        const im = new Image()
        im.onload = () => resolve(im)
        im.onerror = () => resolve(null)
        im.src = LOGO_URL
      })
    }
    return done
  }
})()

function setLetterSpacing(ctx, spacing) {
  try { ctx.letterSpacing = spacing } catch { /* older browsers: skip */ }
}

/** Shrink-to-fit one line: returns the font size (≤ startSize) that renders
 * `text` within `maxWidth`, never falling below `minSize`. Weight is 900 by
 * default; the shield fronts call it with 800 (the chosen design's weight). */
function fitFontSize(ctx, text, startSize, minSize, maxWidth, weight = 900) {
  let size = startSize
  ctx.font = `${weight} ${size}px ${FONT}`
  while (size > minSize && ctx.measureText(text).width > maxWidth) {
    size -= 2
    ctx.font = `${weight} ${size}px ${FONT}`
  }
  return size
}

/* ── ROUNDED-DOT QR (3× supersampled — see header) ───────────────────────── */
async function drawDotQR(ctx, link, cx, cy, size, logoImg) {
  const QRCode = (await import('qrcode')).default
  const qr = QRCode.create(link, { errorCorrectionLevel: 'H' })
  const n = qr.modules.size
  const data = qr.modules.data
  const quiet = 2
  const SS = 3
  const px = Math.ceil(size * SS)
  const off = document.createElement('canvas')
  off.width = px
  off.height = px
  const octx = off.getContext('2d')
  const cell = px / (n + quiet * 2)
  // radius 0.50 = dots just touch: with 0.46 the inter-dot gaps survive the
  // JPEG/PDF resampling and BOTH jsQR and cv2 failed to read at some
  // sampling scales — touching dots read as solid modules at every scale.
  octx.fillStyle = NAVY
  for (let r = 0; r < n; r += 1) {
    for (let c = 0; c < n; c += 1) {
      if (data[r * n + c]) {
        octx.beginPath()
        octx.arc((quiet + c + 0.5) * cell, (quiet + r + 0.5) * cell, cell * 0.5, 0, Math.PI * 2)
        octx.fill()
      }
    }
  }
  if (logoImg) {
    const ls = px * 0.22
    const lx = px / 2 - ls / 2
    const ly = px / 2 - ls / 2
    const pad = 7 * SS
    octx.save()
    roundRectPath(octx, lx - pad, ly - pad, ls + pad * 2, ls + pad * 2, 16 * SS)
    octx.fillStyle = '#FFFFFF'
    octx.fill()
    octx.drawImage(logoImg, lx, ly, ls, ls)
    octx.restore()
  }
  ctx.drawImage(off, cx - size / 2, cy - size / 2, size, size)
}

function newCardCanvas() {
  const SCALE = 1.2
  const canvas = document.createElement('canvas')
  canvas.width = Math.round(CARD_W_PX * SCALE)
  canvas.height = Math.round(CARD_H_PX * SCALE)
  const ctx = canvas.getContext('2d')
  ctx.scale(SCALE, SCALE)
  ctx.textBaseline = 'top'
  // JPEG has no alpha: seed WHITE so the area outside the rounded card is
  // paper-white in the PDF — never black wedges (note #25-2).
  ctx.fillStyle = '#FFFFFF'
  ctx.fillRect(0, 0, CARD_W_PX, CARD_H_PX)
  return { canvas, ctx }
}

function paintFace(ctx, style) {
  const W = CARD_W_PX
  const H = CARD_H_PX
  const g = ctx.createLinearGradient(W, 0, 0, H)
  g.addColorStop(0, style.gradient[0])
  g.addColorStop(0.55, style.gradient[1])
  g.addColorStop(1, style.gradient[2])
  roundRectPath(ctx, 0, 0, W, H, 44)
  ctx.fillStyle = g
  ctx.fill()
  ctx.strokeStyle = style.border
  ctx.lineWidth = 2.5
  roundRectPath(ctx, 4, 4, W - 8, H - 8, 40)
  ctx.stroke()
}

/**
 * Subtle geometric pattern behind the code (note #13a): plain diamonds —
 * NEVER Islamic ornament — very light, count derived from the first two
 * digits of the student's code, spanning the code band width.
 */
function drawCodePattern(ctx, code, cx, cy, W, accent) {
  const digits = String(code || '').replace(/\D/g, '')
  const seed = digits.length >= 2 ? Number(digits.slice(0, 2)) : (digits.length ? Number(digits) * 7 : 11)
  const n = 3 + (seed % 5) // 3..7 diamonds
  const span = Math.min(W - 220, 620)
  const step = span / n
  ctx.save()
  ctx.globalAlpha = 0.12
  ctx.fillStyle = accent
  for (let i = 0; i < n; i += 1) {
    const px = cx - span / 2 + step * (i + 0.5)
    const s = 5 + ((seed >> i) % 3)
    ctx.beginPath()
    ctx.moveTo(px, cy - s)
    ctx.lineTo(px + s, cy)
    ctx.lineTo(px, cy + s)
    ctx.lineTo(px - s, cy)
    ctx.closePath()
    ctx.fill()
  }
  ctx.restore()
}

/** Subtle rounded inner frame (note #9-3) — a thin accent line inset from
 * the card edge, echoing the outer rounded border. */
function drawInnerFrame(ctx, style, W, H) {
  ctx.save()
  ctx.globalAlpha = 0.26
  ctx.strokeStyle = style.accent
  ctx.lineWidth = 1.6
  roundRectPath(ctx, 14, 14, W - 28, H - 28, 34)
  ctx.stroke()
  ctx.restore()
}

/** Soft corner shapes inside the gradient (note #9-3): two big translucent
 * white circles clipped to the card rounding — gentle depth, no banding. */
function drawCornerShapes(ctx, W, H) {
  ctx.save()
  roundRectPath(ctx, 0, 0, W, H, 44)
  ctx.clip()
  ctx.globalAlpha = 0.06
  ctx.fillStyle = '#FFFFFF'
  ctx.beginPath()
  ctx.arc(W - 30, 40, 170, 0, Math.PI * 2)
  ctx.fill()
  ctx.globalAlpha = 0.045
  ctx.beginPath()
  ctx.arc(40, H - 40, 140, 0, Math.PI * 2)
  ctx.fill()
  ctx.restore()
}

/** Chip-like emblem (note #9-3): a bank-card chip drawn with the style's
 * accent color — rounded body + contact grid. */
function drawChip(ctx, cx, cy, accent) {
  ctx.save()
  ctx.globalAlpha = 0.85
  ctx.strokeStyle = accent
  ctx.lineWidth = 2.2
  roundRectPath(ctx, cx - 28, cy - 21, 56, 42, 9)
  ctx.stroke()
  ctx.globalAlpha = 0.5
  ctx.lineWidth = 1.6
  ctx.beginPath(); ctx.moveTo(cx - 28, cy - 7); ctx.lineTo(cx + 28, cy - 7); ctx.stroke()
  ctx.beginPath(); ctx.moveTo(cx - 28, cy + 7); ctx.lineTo(cx + 28, cy + 7); ctx.stroke()
  ctx.beginPath(); ctx.moveTo(cx - 9, cy - 21); ctx.lineTo(cx - 9, cy + 21); ctx.stroke()
  ctx.beginPath(); ctx.moveTo(cx + 9, cy - 21); ctx.lineTo(cx + 9, cy + 21); ctx.stroke()
  ctx.restore()
}

/** Top ornament band (note #9-3): chip on one corner, bilingual micro-text
 * (بطاقة طالب / STUDENT CARD) on the other. */
function drawTopBand(ctx, style, W) {
  drawChip(ctx, 92, 64, style.accent)
  ctx.save()
  ctx.textAlign = 'right'
  ctx.fillStyle = style.accent
  ctx.font = `700 19px ${FONT}`
  ctx.fillText('بطاقة طالب', W - 56, 58)
  ctx.fillStyle = style.sub
  ctx.font = `700 15px ${MONO}`
  setLetterSpacing(ctx, '3px')
  ctx.fillText('STUDENT CARD', W - 56, 84)
  setLetterSpacing(ctx, '0px')
  ctx.restore()
}

/** Footer micro-line (note #9-3 + #13b): tiny letterspaced line — prints the
 * center's name AS STORED in the system (never hardcoded); falls back to the
 * academy wordmark when branding has no name yet. */
function drawFooterLine(ctx, style, W, H, centerName) {
  ctx.save()
  ctx.globalAlpha = 0.55
  ctx.textAlign = 'center'
  ctx.fillStyle = style.sub
  ctx.font = `700 14px ${FONT}`
  setLetterSpacing(ctx, '2px')
  ctx.fillText(String(centerName || 'AL-NOKHBBA · NOKHBA ACADEMY').slice(0, 48), W / 2, H - 34)
  setLetterSpacing(ctx, '0px')
  ctx.restore()
}

/** Wordmark (note #12-2): the النخبة word ONLY — no emblem — in the style's
 * accent color, centered at (cx, cy). */
function drawLogoLockup(ctx, style, cx, cy) {
  ctx.save()
  ctx.textAlign = 'center'
  ctx.textBaseline = 'alphabetic'
  ctx.fillStyle = style.accent
  ctx.font = `900 64px ${FONT}`
  ctx.fillText('النخبة', cx, cy + 22)
  ctx.restore()
}

/* ═══ درع النخبة (nokhba-shield) — dedicated layout ═══════════════════════
   Owner choice 2026-12-10 (showcase v6, Canva Crest/Shield). Flat cream
   face; navy shield with a gold rim carrying the diamond + wordmark (the
   new logo's bowl+diamond); name below; white data chips; QR on the back
   inside a shield-cut tile with a gold base. The QR itself is drawn by the
   UNCHANGED drawDotQR (EC 'H', touching dots — the geometry already verified
   scannable), only the frame around it is new. */

const SHIELD_SRC_W = 74 // SVG viewBox width the path coords below are written in
const SHIELD_PATH_OUTER = 'M37 2 L70 12 V44 C70 62 55 74 37 80 C19 74 4 62 4 44 V12 Z'
const SHIELD_PATH_INNER = 'M37 10 L63 18 V44 C63 58 51 68 37 73 C23 68 11 58 11 44 V18 Z'
const shieldPaths = (() => {
  let cache = null
  return () => {
    if (!cache) cache = { outer: new Path2D(SHIELD_PATH_OUTER), inner: new Path2D(SHIELD_PATH_INNER) }
    return cache
  }
})()

function paintShieldFace(ctx, W, H, style) {
  roundRectPath(ctx, 0, 0, W, H, 44)
  ctx.fillStyle = style.flat
  ctx.fill()
}

/** The shield emblem scaled to (w × h) px with its top-left at
 * (cx − w/2, top): navy body, gold rim (2.5 SVG units) + faint inner
 * outline, gold diamond and النخبة wordmark inside the body. */
function drawShieldEmblem(ctx, cx, top, w, h, style) {
  const { outer, inner } = shieldPaths()
  const s = w / SHIELD_SRC_W
  ctx.save()
  ctx.translate(cx - w / 2, top)
  ctx.scale(s, s)
  ctx.fillStyle = '#0B1F3A'
  ctx.fill(outer)
  ctx.lineJoin = 'round'
  ctx.strokeStyle = style.accent
  ctx.lineWidth = 2.5
  ctx.stroke(outer)
  ctx.save()
  ctx.globalAlpha = 0.55
  ctx.lineWidth = 1
  ctx.stroke(inner)
  ctx.restore()
  ctx.restore()
  // Diamond + wordmark centered inside the body (upper part of the shield)
  const bodyCx = cx
  const bodyCy = top + h * 0.44
  const dm = w * 0.13
  ctx.save()
  ctx.fillStyle = style.accent
  ctx.translate(bodyCx, bodyCy - w * 0.09)
  ctx.rotate(Math.PI / 4)
  roundRectPath(ctx, -dm / 2, -dm / 2, dm, dm, dm * 0.22)
  ctx.fill()
  ctx.restore()
  ctx.textAlign = 'center'
  ctx.textBaseline = 'alphabetic'
  ctx.fillStyle = style.accent
  ctx.font = `900 ${Math.round(w * 0.185)}px ${FONT}`
  ctx.fillText('النخبة', bodyCx, bodyCy + w * 0.185)
  ctx.textBaseline = 'top'
}

/** Measure the white data pills (showcase v6 .chip2): shrink the font until
 * the row fits, return { size, ws, total, gap, h } — or null when empty. */
function measureShieldChips(ctx, items, W) {
  const list = (items || []).filter(Boolean)
  if (!list.length) return null
  let size = 27
  const gap = 16
  const PAD = 28
  const MAXW = W - 170
  const widths = (s) => {
    ctx.font = `700 ${s}px ${FONT}`
    return list.map((t) => ctx.measureText(t).width + PAD * 2)
  }
  let ws = widths(size)
  let total = ws.reduce((a, b) => a + b, 0) + gap * (list.length - 1)
  while (size > 19 && total > MAXW) {
    size -= 2
    ws = widths(size)
    total = ws.reduce((a, b) => a + b, 0) + gap * (list.length - 1)
  }
  if (typeof console !== 'undefined') console.log('CHIPS_MEASURE', JSON.stringify({ size, ws, total }))
  return { size, ws, total, gap, h: Math.round(size * 1.9) }
}

/** Draw the measured pills as one centered row (RTL: first chip rightmost).
 * x is the row's RIGHT edge and advances leftward — each pill is drawn
 * right-edge anchored at [x−w, x] so consecutive pills never overlap. */
function drawShieldChips(ctx, m, items, cy, W, style) {
  const list = (items || []).filter(Boolean)
  if (!m || !list.length) return
  let x = W / 2 + m.total / 2
  if (typeof console !== 'undefined') console.log('CHIPS_DRAW', JSON.stringify({ x0: x, total: m.total, ws: m.ws, W }))
  const r = Math.round(m.h * 0.36)
  ctx.textAlign = 'center'
  list.forEach((t, i) => {
    const w = m.ws[i]
    const cxp = x - w
    roundRectPath(ctx, cxp, cy, w, m.h, r)
    ctx.fillStyle = '#FFFFFF'
    ctx.fill()
    ctx.strokeStyle = style.chipline || '#E4DCC6'
    ctx.lineWidth = 2.2
    ctx.stroke()
    ctx.fillStyle = style.nameColor
    ctx.font = `700 ${m.size}px ${FONT}`
    ctx.textBaseline = 'middle'
    ctx.fillText(t, cxp + w / 2, cy + m.h / 2 + 1)
    ctx.textBaseline = 'top'
    x -= w + m.gap
  })
}

/** Muted footer micro-line: the center's name AS STORED (note #13b), falling
 * back to the academy tagline when branding has no name yet. */
function drawShieldFooter(ctx, W, H, centerName, style) {
  ctx.save()
  ctx.textAlign = 'center'
  ctx.fillStyle = style.sub
  ctx.font = `600 22px ${FONT}`
  setLetterSpacing(ctx, '1px')
  ctx.fillText(String(centerName || 'النخبة · إدارة الحصص الذكية').slice(0, 48), W / 2, H - 52)
  setLetterSpacing(ctx, '0px')
  ctx.restore()
}

/** Rounded rect with independent top/bottom radii — the shield-cut QR tile
 * (tight top corners, wide bottom corners, echoing the crest). */
function shieldTilePath(ctx, x, y, w, h, rTop, rBottom) {
  ctx.beginPath()
  ctx.moveTo(x + rTop, y)
  ctx.lineTo(x + w - rTop, y)
  ctx.arcTo(x + w, y, x + w, y + rTop, rTop)
  ctx.lineTo(x + w, y + h - rBottom)
  ctx.arcTo(x + w, y + h, x + w - rBottom, y + h, rBottom)
  ctx.lineTo(x + rBottom, y + h)
  ctx.arcTo(x, y + h, x, y + h - rBottom, rBottom)
  ctx.lineTo(x, y + rTop)
  ctx.arcTo(x, y, x + rTop, y, rTop)
  ctx.closePath()
}

/**
 * FRONT (note #32-2 + #8-2): logo + student NAME + F-code over a thin accent
 * line + stage/group — the student's own identity; their own QR on the back.
 * The whole content block is measured first and centered VERTICALLY (even
 * margins top and bottom, no top-heavy stack), and the name takes more size
 * when there is room (start 66px, was 56).
 */
export async function paintCardFront({ student, style: styleId, centerName } = {}) {
  await loadFonts()
  const style = CARD_STYLES[normalizeCardStyle(styleId)]
  const { canvas, ctx } = newCardCanvas()
  const W = CARD_W_PX
  const H = CARD_H_PX
  // ── درع النخبة layout (owner choice): flat cream + shield emblem + name +
  // white data chips; the whole block measured and centered vertically.
  if (style.kind === 'shield') {
    paintShieldFace(ctx, W, H, style)
    const name = String(student?.name || '').trim()
    const code = String(student?.code || '').trim()
    const meta = [student?.group_name, student?.stage].filter(Boolean).join(' · ')
    const SH_W = 173
    const SH_H = 191
    const GAP_EMBLEM_NAME = 20
    const GAP_NAME_CHIPS = 18
    const maxW = W - 170
    let nameSize = 0
    let nameLines = []
    if (name) {
      nameSize = fitFontSize(ctx, name, 58, 34, maxW, 800)
      nameLines = [name]
      if (nameSize <= 34 && name.includes(' ')) {
        const words = name.split(/\s+/)
        let best = null
        ctx.font = `800 46px ${FONT}`
        for (let k = 1; k < words.length; k += 1) {
          const l1 = words.slice(0, k).join(' ')
          const l2 = words.slice(k).join(' ')
          const spread = Math.abs(ctx.measureText(l1).width - ctx.measureText(l2).width)
          if (!best || spread < best.spread) best = { l1, l2, spread }
        }
        nameLines = [best.l1, best.l2]
        nameSize = Math.min(fitFontSize(ctx, best.l1, 46, 28, maxW, 800), fitFontSize(ctx, best.l2, 46, 28, maxW, 800))
      }
    }
    const nameH = name ? (nameLines.length === 1 ? nameSize : nameSize * 2 + 12) : 0
    const chips = [`كود ${code}`.trim(), meta].filter((t) => t && t !== 'كود')
    const m = measureShieldChips(ctx, chips, W)
    const chipsH = m ? m.h : 0
    const footerZone = 56
    const blockH = SH_H + (name ? GAP_EMBLEM_NAME + nameH : 0) + (m ? GAP_NAME_CHIPS + chipsH : 0)
    const y0 = 44 + ((H - 44 - footerZone) - blockH) / 2
    let y = y0
    drawShieldEmblem(ctx, W / 2, y, SH_W, SH_H, style)
    y += SH_H + (name ? GAP_EMBLEM_NAME : 0)
    if (name) {
      ctx.textAlign = 'center'
      ctx.font = `800 ${nameSize}px ${FONT}`
      ctx.fillStyle = style.nameColor
      ctx.fillText(nameLines[0], W / 2, y)
      if (nameLines.length === 2) ctx.fillText(nameLines[1], W / 2, y + nameSize + 12)
      y += nameH + (m ? GAP_NAME_CHIPS : 0)
    }
    if (m) drawShieldChips(ctx, m, chips, y, W, style)
    drawShieldFooter(ctx, W, H, centerName, style)
    return canvas
  }
  paintFace(ctx, style)
  drawInnerFrame(ctx, style, W, H)
  drawCornerShapes(ctx, W, H)
  drawTopBand(ctx, style, W)
  drawFooterLine(ctx, style, W, H, centerName)

  const name = String(student?.name || '').trim()
  const code = String(student?.code || '').trim()
  const meta = [student?.group_name, student?.stage].filter(Boolean).join(' — ')

  // Measure the name first (shrink → wrap, note #33) so the whole block can
  // be centered. Long names: shrink first; below the readable floor, wrap
  // onto two balanced centered lines — never cut, never overlapping.
  const maxW = W - 150
  let nameSize = 0
  let nameLines = []
  if (name) {
    nameSize = fitFontSize(ctx, name, 66, 38, maxW)
    nameLines = [name]
    if (nameSize <= 38 && name.includes(' ')) {
      const words = name.split(/\s+/)
      let best = null
      ctx.font = `900 52px ${FONT}`
      for (let k = 1; k < words.length; k += 1) {
        const l1 = words.slice(0, k).join(' ')
        const l2 = words.slice(k).join(' ')
        const spread = Math.abs(ctx.measureText(l1).width - ctx.measureText(l2).width)
        if (!best || spread < best.spread) best = { l1, l2, spread }
      }
      nameLines = [best.l1, best.l2]
      nameSize = Math.min(fitFontSize(ctx, best.l1, 52, 30, maxW), fitFontSize(ctx, best.l2, 52, 30, maxW))
    }
  }
  const nameH = name ? (nameLines.length === 1 ? nameSize : nameSize * 2 + 14) : 0

  // Vertical centering: every element contributes its real height so the
  // block sits balanced between the ornament band and the footer line
  // (note #8-2 centering + note #9-3 ornaments).
  const MARK_S = 76
  const CODE_SIZE = 42
  const META_SIZE = 26
  const GAP_LOGO_NAME = name ? 30 : 0
  const GAP_NAME_CODE = name && code ? 22 : 0
  const CODE_H = code ? CODE_SIZE : 0
  const GAP_CODE_LINE = code ? 10 : 0
  const LINE_H = code ? 4 : 0
  const GAP_LINE_META = meta ? 16 : 0
  const META_H = meta ? META_SIZE : 0
  const blockH = MARK_S + GAP_LOGO_NAME + nameH + GAP_NAME_CODE + CODE_H + GAP_CODE_LINE + LINE_H + GAP_LINE_META + META_H
  const TOP_BAND = 96
  const FOOTER_H = 56
  let y = TOP_BAND + ((H - TOP_BAND - FOOTER_H) - blockH) / 2

  drawLogoLockup(ctx, style, W / 2, y + MARK_S / 2)
  y += MARK_S + GAP_LOGO_NAME

  ctx.textAlign = 'center'
  if (name) {
    ctx.font = `900 ${nameSize}px ${FONT}`
    ctx.fillStyle = style.nameColor
    ctx.fillText(nameLines[0], W / 2, y)
    if (nameLines.length === 2) ctx.fillText(nameLines[1], W / 2, y + nameSize + 14)
    y += nameH
  }
  y += GAP_NAME_CODE
  if (code) {
    // F-code over a thin accent line (note #30) — no dark rectangle (#25-1);
    // a very light geometric pattern (diamonds, count from the first two
    // digits — note #13a) sits behind the code band.
    drawCodePattern(ctx, code, W / 2, y + CODE_SIZE / 2 + 2, W, style.accent)
    ctx.font = `800 ${CODE_SIZE}px ${MONO}`
    setLetterSpacing(ctx, '6px')
    ctx.fillStyle = style.codeColor
    ctx.fillText(code, W / 2, y)
    setLetterSpacing(ctx, '0px')
    const codeW = Math.min(ctx.measureText(code).width + 48, W - 200)
    y += CODE_H + GAP_CODE_LINE
    ctx.fillStyle = style.accent
    roundRectPath(ctx, W / 2 - codeW / 2, y, codeW, LINE_H, 2)
    ctx.fill()
    y += LINE_H
  }
  y += GAP_LINE_META
  if (meta) {
    ctx.font = `300 ${META_SIZE}px ${FONT}`
    ctx.fillStyle = style.sub
    ctx.fillText(meta, W / 2, y)
  }
  return canvas
}

/**
 * BACK (note #32-2 + #33): the student's own QR in a white rounded tile —
 * the SAME token the QR modal shows — with the Nokhba name + tagline line
 * under it (the platform link stays OFF the card).
 */
export async function paintCardBack({ link, student, style: styleId, centerName } = {}) {
  await loadFonts()
  const logoImg = await loadLogo()
  const style = CARD_STYLES[normalizeCardStyle(styleId)]
  const { canvas, ctx } = newCardCanvas()
  const W = CARD_W_PX
  const H = CARD_H_PX
  // ── درع النخبة back (owner choice): the QR in a shield-cut white tile with
  // a gold base, then code → «امسح لتسجيل الحضور» → the center's name.
  if (style.kind === 'shield') {
    paintShieldFace(ctx, W, H, style)
    const code = String(student?.code || '').trim()
    const TILE = 368
    const RT = 28
    const RB = 62
    const codeH = 28
    const scanH = 30
    const centerH = 22
    const blockH = TILE + 22 + (code ? codeH + 12 : 0) + scanH + 10 + centerH
    const y0 = 48 + ((H - 48 - 48) - blockH) / 2
    const tx = W / 2 - TILE / 2
    shieldTilePath(ctx, tx, y0, TILE, TILE, RT, RB)
    ctx.fillStyle = QR_PANEL_BG
    ctx.fill()
    ctx.strokeStyle = '#0B1F3A'
    ctx.lineWidth = 5
    ctx.stroke()
    // Gold base: paint over the navy stroke at the bottom edge, clipped to
    // the tile shape so the wide bottom corners keep their rounding.
    ctx.save()
    shieldTilePath(ctx, tx, y0, TILE, TILE, RT, RB)
    ctx.clip()
    ctx.fillStyle = style.accent
    ctx.fillRect(tx, y0 + TILE - 15, TILE, 15)
    ctx.restore()
    if (link) {
      try {
        await drawDotQR(ctx, link, W / 2, y0 + TILE / 2, TILE - 64, logoImg)
      } catch { /* leave the empty well on failure */ }
    }
    let by = y0 + TILE + 22
    ctx.textAlign = 'center'
    if (code) {
      ctx.font = `800 ${codeH}px ${MONO}`
      setLetterSpacing(ctx, '4px')
      ctx.fillStyle = style.codeColor
      ctx.fillText(code, W / 2, by)
      setLetterSpacing(ctx, '0px')
      by += codeH + 12
    }
    ctx.font = `800 ${scanH}px ${FONT}`
    ctx.fillStyle = '#0B1F3A'
    ctx.fillText('امسح لتسجيل الحضور', W / 2, by)
    by += scanH + 10
    ctx.font = `700 ${centerH}px ${FONT}`
    ctx.fillStyle = style.sub
    ctx.fillText(String(centerName || 'مركز النخبة التعليمي').slice(0, 40), W / 2, by)
    return canvas
  }
  paintFace(ctx, style)
  drawInnerFrame(ctx, style, W, H)
  drawCornerShapes(ctx, W, H)
  drawTopBand(ctx, style, W)

  // Centered stack (note #12-3/5): QR tile → the student's CODE under it →
  // the center's name (as stored — note #13b) → the tagline. No link text.
  const panel = 340
  const codeH = 30
  const centerH = 22
  const taglineH = 18
  const code = String(student?.code || '').trim()
  const blockH = panel + 20 + codeH + 10 + centerH + 8 + taglineH
  const py = 96 + ((H - 96 - 56) - blockH) / 2
  const px = W / 2 - panel / 2
  roundRectPath(ctx, px, py, panel, panel, 32)
  ctx.fillStyle = QR_PANEL_BG
  ctx.fill()
  if (link) {
    try {
      await drawDotQR(ctx, link, px + panel / 2, py + panel / 2, panel - 40, logoImg)
    } catch { /* leave the empty well on failure */ }
  }
  let by = py + panel + 20
  if (code) {
    ctx.textAlign = 'center'
    ctx.font = `800 ${codeH}px ${MONO}`
    setLetterSpacing(ctx, '4px')
    ctx.fillStyle = style.codeColor
    ctx.fillText(code, W / 2, by)
    setLetterSpacing(ctx, '0px')
  }
  by += codeH + 10
  ctx.textAlign = 'center'
  ctx.font = `700 ${centerH}px ${FONT}`
  ctx.fillStyle = style.accent
  ctx.fillText(String(centerName || 'مركز النخبة التعليمي').slice(0, 40), W / 2, by)
  by += centerH + 8
  ctx.font = `700 ${taglineH}px ${FONT}`
  ctx.fillStyle = style.sub
  ctx.fillText('النخبة · إدارة الحصص الذكية', W / 2, by)
  return canvas
}

/**
 * BLANK STOCK CARD (note #32-6): simple placeholder — dashed write-in lines
 * (name / F-code / stage-group) on the front, a dashed empty QR tile on the
 * back. Printed BEFORE students exist; the real card comes from the
 * student's own page afterwards.
 */
export async function paintBlankFront({ style: styleId, centerName } = {}) {
  await loadFonts()
  const style = CARD_STYLES[normalizeCardStyle(styleId)]
  const { canvas, ctx } = newCardCanvas()
  const W = CARD_W_PX
  const H = CARD_H_PX
  // ── درع النخبة blank front (owner choice): shield emblem + three dashed
  // write-in rows on the flat cream face — same balance as the student front.
  if (style.kind === 'shield') {
    paintShieldFace(ctx, W, H, style)
    const SH_W = 150
    const SH_H = 166
    const GAP_EMBLEM_ROWS = 30
    const ROW_STRIDE = 84
    const rowsH = 2 * ROW_STRIDE + 28
    const blockH = SH_H + GAP_EMBLEM_ROWS + rowsH
    const y0 = 44 + ((H - 44 - 56) - blockH) / 2
    drawShieldEmblem(ctx, W / 2, y0, SH_W, SH_H, style)
    ctx.textAlign = 'center'
    ctx.strokeStyle = style.sub
    ctx.fillStyle = style.sub
    ctx.lineWidth = 2.5
    ctx.setLineDash([12, 10])
    const labels = ['الاسم', 'كود الطالب', 'المجموعة / المرحلة']
    const rowTop = (i) => y0 + SH_H + GAP_EMBLEM_ROWS + i * ROW_STRIDE
    labels.forEach((label, i) => {
      ctx.font = `600 22px ${FONT}`
      ctx.fillText(label, W / 2 - 334, rowTop(i))
      const ly = rowTop(i) + 28
      ctx.beginPath()
      ctx.moveTo(W / 2 - 300, ly)
      ctx.lineTo(W / 2 + 300, ly)
      ctx.stroke()
    })
    ctx.setLineDash([])
    drawShieldFooter(ctx, W, H, centerName, style)
    return canvas
  }
  paintFace(ctx, style)
  drawInnerFrame(ctx, style, W, H)
  drawCornerShapes(ctx, W, H)
  drawTopBand(ctx, style, W)
  drawFooterLine(ctx, style, W, H, centerName)

  // Same vertical balance as the student front (note #8-2): lockup + three
  // write-in rows (label above a dashed line), block centered top/bottom.
  const ROW_STRIDE = 84 // label-top → next label-top (28 label zone + line + 56 gap)
  const rowsH = 2 * ROW_STRIDE + 28 // last dashed line sits 28 under its label
  const blockH = 76 + 34 + rowsH
  const y0 = 96 + ((H - 96 - 56) - blockH) / 2
  drawLogoLockup(ctx, style, W / 2, y0 + 38)

  ctx.textAlign = 'center'
  ctx.strokeStyle = style.sub
  ctx.fillStyle = style.sub
  ctx.lineWidth = 2.5
  ctx.setLineDash([12, 10])
  const labels = ['الاسم', 'كود الطالب', 'المجموعة / المرحلة']
  const rowTop = (i) => y0 + 110 + i * ROW_STRIDE
  labels.forEach((label, i) => {
    ctx.font = `300 22px ${FONT}`
    ctx.fillText(label, W / 2 - 334, rowTop(i))
    const ly = rowTop(i) + 28
    ctx.beginPath()
    ctx.moveTo(W / 2 - 300, ly)
    ctx.lineTo(W / 2 + 300, ly)
    ctx.stroke()
  })
  ctx.setLineDash([])
  return canvas
}

export async function paintBlankBack({ style: styleId, centerName } = {}) {
  await loadFonts()
  const style = CARD_STYLES[normalizeCardStyle(styleId)]
  const { canvas, ctx } = newCardCanvas()
  const W = CARD_W_PX
  const H = CARD_H_PX
  // ── درع النخبة blank back (owner choice): dashed shield-cut tile + the
  // center's name + tagline (no code — no student exists yet; note #13b).
  if (style.kind === 'shield') {
    paintShieldFace(ctx, W, H, style)
    ctx.textAlign = 'center'
    ctx.strokeStyle = style.sub
    ctx.fillStyle = style.sub
    ctx.lineWidth = 3
    ctx.setLineDash([14, 11])
    const TILE = 368
    const centerH = 22
    const taglineH = 18
    const blockH = TILE + 22 + centerH + 8 + taglineH
    const y0 = 48 + ((H - 48 - 48) - blockH) / 2
    shieldTilePath(ctx, W / 2 - TILE / 2, y0, TILE, TILE, 28, 62)
    ctx.stroke()
    ctx.setLineDash([])
    let by = y0 + TILE + 22
    ctx.font = `700 ${centerH}px ${FONT}`
    ctx.fillStyle = style.codeColor
    ctx.fillText(String(centerName || 'مركز النخبة التعليمي').slice(0, 40), W / 2, by)
    by += centerH + 8
    ctx.font = `700 ${taglineH}px ${FONT}`
    ctx.fillStyle = style.sub
    ctx.fillText('النخبة · إدارة الحصص الذكية', W / 2, by)
    return canvas
  }
  paintFace(ctx, style)
  drawInnerFrame(ctx, style, W, H)
  drawCornerShapes(ctx, W, H)
  drawTopBand(ctx, style, W)

  // Centered stack: dashed QR tile → center name → tagline (no code — no
  // student exists yet; note #13b).
  ctx.textAlign = 'center'
  ctx.strokeStyle = style.sub
  ctx.fillStyle = style.sub
  ctx.lineWidth = 3
  ctx.setLineDash([14, 11])
  const tile = 340
  const centerH = 22
  const taglineH = 18
  const blockH = tile + 20 + centerH + 8 + taglineH
  const py = 96 + ((H - 96 - 56) - blockH) / 2
  roundRectPath(ctx, W / 2 - tile / 2, py, tile, tile, 32)
  ctx.stroke()
  ctx.setLineDash([])
  let by = py + tile + 20
  ctx.font = `700 ${centerH}px ${FONT}`
  ctx.fillStyle = style.accent
  ctx.fillText(String(centerName || 'مركز النخبة التعليمي').slice(0, 40), W / 2, by)
  by += centerH + 8
  ctx.font = `700 ${taglineH}px ${FONT}`
  ctx.fillStyle = style.sub
  ctx.fillText('النخبة · إدارة الحصص الذكية', W / 2, by)
  return canvas
}

/** Render one card face → JPEG data URL (0.92 keeps the sheet light). */
async function renderToImage(painter, opts) {
  const canvas = await painter(opts)
  return canvas.toDataURL('image/jpeg', 0.92)
}

/**
 * Resolve portal links for a list of students (concurrency 4). Each entry
 * uses the student's OWN token — the same one the QR modal shows
 * (note #31-3: modal link, WhatsApp share and printed card must match).
 * @returns {Promise<{ entries: Array<{student, link}>, failed: number }>}
 */
export async function buildStudentCardEntries(students = [], { onProgress } = {}) {
  const list = (students || []).filter(Boolean)
  const entries = []
  let failed = 0
  const CHUNK = 4
  for (let i = 0; i < list.length; i += CHUNK) {
    const slice = list.slice(i, i + CHUNK)
    const results = await Promise.all(slice.map(async (student) => {
      try {
        const token = await getOrCreateStudentToken(student.id)
        if (!token) return null
        return { student, link: buildStudentQRLink(token) }
      } catch {
        return null
      }
    }))
    for (const r of results) {
      if (r) entries.push(r)
      else failed += 1
    }
    onProgress?.(Math.min(i + CHUNK, list.length), list.length)
  }
  return { entries, failed }
}

const loadJsPDF = async () => (await import('jspdf')).default

/**
 * Compose the A4 sheet: 2 × 4 cards per page with dashed cut guides.
 * PAGE ORDER (owner request 2026-12-10 — duplex sheets): each batch of 8
 * pairs composes as [fronts page, THEN the backs page OF THOSE SAME cards]
 * before the next batch starts — so printing double-sided (long-edge flip)
 * puts every back exactly behind its front. `pairs` = [{ front, back }].
 */
async function composeCardsPdf({ pairs = [], fileName = 'nokhba-student-cards.pdf', download = true, label = 'student QR cards' } = {}) {
  if (!pairs.length) return { success: false, skipped: true }

  const jsPDF = await loadJsPDF()
  const doc = new jsPDF({ orientation: 'portrait', unit: 'mm', format: 'a4' })
  const pageW = doc.internal.pageSize.getWidth()   // 210
  const pageH = doc.internal.pageSize.getHeight()  // 297

  const COLS = 2
  const ROWS = 4
  const PER_PAGE = COLS * ROWS
  const MARGIN_X = 16
  const MARGIN_Y = 14
  const GAP_X = pageW - 2 * MARGIN_X - 2 * CARD_W_MM // 6.8 → symmetric columns
  const GAP_Y = 9
  const CELL_H = CARD_H_MM + GAP_Y

  const drawGuides = () => {
    doc.setDrawColor(176, 186, 204)
    doc.setLineWidth(0.25)
    doc.setLineDashPattern([1, 1.2], 0)
    for (let r = 0; r < ROWS; r += 1) {
      for (let c = 0; c < COLS; c += 1) {
        const x = MARGIN_X + c * (CARD_W_MM + GAP_X)
        const y = MARGIN_Y + r * CELL_H
        if (y + CARD_H_MM > pageH - 14) continue
        doc.rect(x, y, CARD_W_MM, CARD_H_MM)
      }
    }
    doc.setLineDashPattern([], 0)
  }

  const footer = (text) => {
    doc.setFont('helvetica', 'normal')
    doc.setFontSize(7)
    doc.setTextColor(130)
    doc.text(text, pageW / 2, pageH - 6, { align: 'center' })
  }

  let pageStarted = false
  const startPage = (side) => {
    if (pageStarted) doc.addPage()
    pageStarted = true
    drawGuides()
    footer(`Nokhba ${label} — ${side} — cut along the dashed lines`)
  }

  const placeFaces = (imgs, side) => {
    for (let i = 0; i < imgs.length; i += 1) {
      const slot = i % PER_PAGE
      if (slot === 0) startPage(side)
      const r = Math.floor(slot / COLS)
      // BACKS mirror each row (notes #11/#12-7): flipping the sheet on its
      // long edge swaps left/right, so the back of the card printed at
      // column 0 must be printed at the LAST column of the same row — then
      // every back lines up exactly behind its front. Single-slot pages
      // keep their position (note #11: single-card PDF stays as is).
      const c = side === 'BACK' ? COLS - 1 - (slot % COLS) : slot % COLS
      const x = MARGIN_X + c * (CARD_W_MM + GAP_X)
      const y = MARGIN_Y + r * CELL_H
      doc.addImage(imgs[i], 'JPEG', x, y, CARD_W_MM, CARD_H_MM)
    }
  }

  // SHEET-BY-SHEET composition (owner request 2026-12-10): every batch of 8
  // pairs prints its fronts page immediately followed by the backs page of
  // THE SAME cards — duplex (long-edge flip) then aligns each back behind
  // its front. A single pair still gives page 1 = front, page 2 = back.
  for (let base = 0; base < pairs.length; base += PER_PAGE) {
    const batch = pairs.slice(base, base + PER_PAGE)
    placeFaces(batch.map((p) => p.front), 'FRONT')
    placeFaces(batch.map((p) => p.back), 'BACK')
  }

  if (download) {
    doc.save(fileName)
  }
  return { success: true, cards: pairs.length, pages: doc.getNumberOfPages() }
}

/**
 * Print ONE student's card (front + back) — the student's OWN QR token, so
 * the printed QR is identical to the QR-modal link and WhatsApp share.
 */
export async function printStudentCardPdf(student, { style, download = true, centerName } = {}) {
  if (!student?.id) return { success: false, reason: 'student' }
  const token = await getOrCreateStudentToken(student.id)
  if (!token) return { success: false, reason: 'token' }
  const link = buildStudentQRLink(token)
  const chosen = style || getSavedCardStyle()
  const [front, back] = await Promise.all([
    renderToImage(paintCardFront, { student, style: chosen, centerName }),
    renderToImage(paintCardBack, { link, student, style: chosen, centerName }),
  ])
  const safeCode = String(student.code || student.id).replace(/[^A-Za-z0-9-]/g, '_')
  return composeCardsPdf({ pairs: [{ front, back }], fileName: `nokhba-card-${safeCode}.pdf`, download, label: 'student QR card' })
}

/**
 * Print cards for MANY students (bulk selection / whole center) — ALL
 * selected students print (note #32-5: no card-holding filter).
 */
export async function printStudentsCardsPdf(students, { style, download = true, onProgress, centerName } = {}) {
  const { entries, failed } = await buildStudentCardEntries(students, {
    onProgress: (done, t) => onProgress?.(Math.round((done / Math.max(t, 1)) * 50), 100),
  })
  if (!entries.length) return { success: false, failed, printed: 0 }
  const chosen = style || getSavedCardStyle()
  const pairs = []
  for (let i = 0; i < entries.length; i += 1) {
    const { student, link } = entries[i]
    const [front, back] = await Promise.all([
      renderToImage(paintCardFront, { student, style: chosen, centerName }),
      renderToImage(paintCardBack, { link, student, style: chosen, centerName }),
    ])
    pairs.push({ front, back })
    onProgress?.(50 + Math.round(((i + 1) / entries.length) * 50), 100)
  }
  const res = await composeCardsPdf({ pairs, fileName: 'nokhba-student-cards.pdf', download })
  return { ...res, failed, printed: pairs.length }
}

/**
 * Print N BLANK placeholder cards (note #32-6): simple stock — dashed
 * write-in lines + dashed empty QR tile, same selected style. Printed
 * BEFORE students exist; no codes, no pool, no bookkeeping.
 * @param {number} count 1–40 — 8 per A4 page (fronts page + backs page).
 */
export async function printPlaceholderCardsPdf(count = 8, { style, download = true, centerName } = {}) {
  const n = Math.max(1, Math.min(40, Math.floor(Number(count) || 0)))
  const chosen = style || getSavedCardStyle()
  const pairs = []
  for (let i = 0; i < n; i += 1) {
    const [front, back] = await Promise.all([
      renderToImage(paintBlankFront, { style: chosen, centerName }),
      renderToImage(paintBlankBack, { style: chosen, centerName }),
    ])
    pairs.push({ front, back })
  }
  return composeCardsPdf({ pairs, fileName: 'nokhba-blank-cards.pdf', download, label: 'blank stock cards' })
}
