#!/usr/bin/env python3
"""Build the browser-harness module from the REAL shipped studentCardPdf.js:
only the './qrPdfWhatsApp' import is stubbed (DB token plumbing) — every
painter line tested is the exact line that ships."""
SRC = '/home/z/my-project/frontend/src/lib/studentCardPdf.js'
OUT = '/home/z/my-project/scripts/card_harness/_studentCardPdf_harness.mjs'

src = open(SRC, encoding='utf-8').read()
old = "import { getOrCreateStudentToken, buildStudentQRLink } from './qrPdfWhatsApp'"
assert old in src, 'import line not found — stub would diverge from shipped code'
stub = (
    "const getOrCreateStudentToken = async () => 'demo1a2b3c4d5e6f7a8b'\n"
    "const buildStudentQRLink = (token) => `https://al-nokhbba.vercel.app/qr/${token}`"
)
src = src.replace(old, stub)
# harness-only probe: log the measured metrics and the draw positions
probe_measure = "  return { size, ws, total, gap, h: Math.round(size * 1.9) }"
assert probe_measure in src
src = src.replace(probe_measure, "  if (typeof console !== 'undefined') console.log('CHIPS_MEASURE', JSON.stringify({ size, ws, total }))\n" + probe_measure)
probe_draw = "  let x = W / 2 + m.total / 2"
assert probe_draw in src
src = src.replace(probe_draw, probe_draw + "\n  if (typeof console !== 'undefined') console.log('CHIPS_DRAW', JSON.stringify({ x0: x, total: m.total, ws: m.ws, W }))")
open(OUT, 'w', encoding='utf-8').write(src)
print('wrote', OUT, len(src), 'bytes')
