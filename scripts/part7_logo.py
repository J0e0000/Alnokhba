#!/usr/bin/env python3
"""Part 7 — the NEW official logo (kit PDF) everywhere, old logo deleted.

Kit: Nukhba-logo-variants-04495b92.pdf — primary = navy bowl + gold diamond
(navy #0B1F3A, gold #C9A24B, cream #F6F1E4, Cairo Bold). Measured geometry
from the kit render (bowl width U=207): half-annulus outer R=U/2, inner
r=0.44R sharing the same center ON the top line; diamond diagonal 0.425U
centered above with a 0.063U gap; whole mark ≈ 1U × 1U.

Outputs (same filenames/contracts as before → zero code changes):
  nokhba-mark.svg + favicon.svg  — cream rounded tile + mark (pure vector)
  nokhba-mark-bare.svg           — bare mark (pure vector, transparent)
  favicon.ico/favicon-64/apple-touch/icon-192/512/logo-192/512/maskable ×2
  og-image.png (1200×630, navy + cream tile + cream wordmark from the
  previous kit's Cairo wordmark — same word, only the mark changed)
"""
from PIL import Image, ImageDraw, ImageChops
import os

PUB = '/home/z/my-project/frontend/public/'
NAVY = (11, 31, 58)      # kit navy #0B1F3A
GOLD = (201, 162, 75)    # kit gold #C9A24B
CREAM = (246, 241, 228)  # kit cream #F6F1E4
SS = 4                   # supersample factor

# ── mark geometry on a 200×200 box ──────────────────────────────────────────
def draw_mark(size):
    """Bare primary mark, transparent RGBA, mark fit in size×size."""
    S = size * SS
    im = Image.new('RGBA', (S, S), (0, 0, 0, 0))
    d = ImageDraw.Draw(im)
    f = S / 200.0
    cx, cy = 100 * f, 99 * f
    R, r = 100 * f, 44 * f
    # bowl = outer half-disc minus inner half-disc (common center on top line)
    outer = Image.new('L', (S, S), 0)
    ImageDraw.Draw(outer).pieslice([cx - R, cy - R, cx + R, cy + R], 0, 180, fill=255)
    inner = Image.new('L', (S, S), 0)
    ImageDraw.Draw(inner).pieslice([cx - r, cy - r, cx + r, cy + r], 0, 180, fill=255)
    bowl_alpha = ImageChops.subtract(outer, inner)
    bowl = Image.new('RGBA', (S, S), NAVY + (0,))
    bowl.putalpha(bowl_alpha)
    im.alpha_composite(bowl)
    # gold diamond (rotated square), centered above with the kit gap
    dcy = 43.5 * f
    hd = 42.5 * f
    d.polygon([(cx, dcy - hd), (cx + hd, dcy), (cx, dcy + hd), (cx - hd, dcy)], fill=GOLD + (255,))
    return im.resize((size, size), Image.LANCZOS)

def tile(size, bg=CREAM, radius_ratio=0.225, fill_ratio=0.72, full_bleed=False):
    t = Image.new('RGBA', (size, size), (0, 0, 0, 0))
    d = ImageDraw.Draw(t)
    if full_bleed:
        d.rectangle([0, 0, size - 1, size - 1], fill=bg + (255,))
    else:
        d.rounded_rectangle([0, 0, size - 1, size - 1], radius=int(size * radius_ratio), fill=bg + (255,))
    m = draw_mark(size)
    target = int(size * fill_ratio)
    m.thumbnail((target, target), Image.LANCZOS)
    t.alpha_composite(m, ((size - m.size[0]) // 2, (size - m.size[1]) // 2))
    return t

def opaque(img):
    bg = Image.new('RGB', img.size, bg_color_of(img))
    bg.paste(img, mask=img.split()[3])
    return bg

def bg_color_of(img):
    return CREAM  # all tile assets are cream now (kit: cream tile = app icon)

# ── PNG icon set ─────────────────────────────────────────────────────────────
tile(256).resize((64, 64), Image.LANCZOS).save(PUB + 'favicon-64.png')
for s in (16, 32, 48):
    tile(256).resize((s, s), Image.LANCZOS).save(f'/tmp/fav{s}.png')
Image.open('/tmp/fav16.png').save(PUB + 'favicon.ico', sizes=[(16, 16), (32, 32), (48, 48)])
opaque(tile(180, fill_ratio=0.78)).save(PUB + 'apple-touch-icon.png')
opaque(tile(192, fill_ratio=0.78)).save(PUB + 'icon-192.png')
opaque(tile(512, fill_ratio=0.78)).save(PUB + 'icon-512.png')
tile(192).save(PUB + 'logo-192.png')
tile(512).save(PUB + 'logo-512.png')
tile(512, full_bleed=True, fill_ratio=0.62).save(PUB + 'maskable-512.png')
tile(512, full_bleed=True, fill_ratio=0.62).save(PUB + 'logo-maskable-512.png')

# ── SVGs (pure vector — crisp at any size, ~1KB) ────────────────────────────
MARK_PATHS = (
    '<path d="M0 99 A100 100 0 0 0 200 99 L144 99 A44 44 0 0 1 56 99 Z" fill="#0B1F3A"/>'
    '<path d="M100 1 L142.5 43.5 L100 86 L57.5 43.5 Z" fill="#C9A24B"/>'
)
bare = ('<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 200 200" width="200" height="200" '
        'role="img" aria-labelledby="nk-logo-title">\n'
        '<title id="nk-logo-title">النخبة</title>\n' + MARK_PATHS + '\n</svg>\n')
open(PUB + 'nokhba-mark-bare.svg', 'w', encoding='utf-8').write(bare)

# tile version: cream rounded tile + mark scaled 0.72 centered (256 box)
m_scale = 0.72 * 256 / 200
m_off = (256 - 200 * m_scale) / 2
mark_tile = ('<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 256 256" width="256" height="256" '
             'role="img" aria-labelledby="nk-logo-title">\n'
             '<title id="nk-logo-title">النخبة</title>\n'
             '<rect x="0" y="0" width="256" height="256" rx="58" fill="#F6F1E4"/>\n'
             f'<g transform="translate({m_off:.1f} {m_off:.1f}) scale({m_scale:.4f})">{MARK_PATHS}</g>\n'
             '</svg>\n')
open(PUB + 'nokhba-mark.svg', 'w', encoding='utf-8').write(mark_tile)
open(PUB + 'favicon.svg', 'w', encoding='utf-8').write(mark_tile)

# ── og image 1200×630 — rendered by part7_og.py (browser screenshot with the
# real Cairo webfont for the «النخبة» wordmark; the PIL fallback here is only
# tile-on-navy so the asset always exists) ────────────────────────────────────
og = Image.new('RGB', (1200, 630), NAVY)
d = ImageDraw.Draw(og)
for y in range(630):
    t = y / 630
    d.line([(0, y), (1200, y)], fill=(int(11 + 10 * t), int(31 + 12 * t), int(58 + 16 * t)))
tile340 = tile(340, bg=(255, 255, 255), fill_ratio=0.62)
og.paste(tile340, (110, 145), tile340)
og.save(PUB + 'og-image.png')

# ── verify ───────────────────────────────────────────────────────────────────
for f in ['nokhba-mark.svg', 'nokhba-mark-bare.svg', 'favicon.svg', 'favicon.ico', 'favicon-64.png',
          'apple-touch-icon.png', 'icon-192.png', 'icon-512.png', 'logo-192.png', 'logo-512.png',
          'maskable-512.png', 'logo-maskable-512.png', 'og-image.png']:
    p = PUB + f
    ok = os.path.exists(p) and os.path.getsize(p) > 200
    print(('OK ' if ok else 'FAIL ') + f, os.path.getsize(p) if os.path.exists(p) else 0)
print('done')
