#!/usr/bin/env python3
"""Part 5 item 2 — new logo pipeline.
Source: upload/1x1 Redesigned Alnokhba Logo.png (1254x1254, white bg).
Produces: transparent mark + lockup, favicon set, PWA icons, apple-touch,
maskable, og image, and overwrites public/nokhba-mark.svg + favicon.svg with
the new mark (cream rounded tile — same surface contract as the old SVG)."""
from PIL import Image, ImageDraw, ImageFilter
import base64, io

SRC = '/home/z/my-project/upload/1x1 Redesigned Alnokhba Logo.png'
PUB = '/home/z/my-project/frontend/public/'
NAVY = (11, 31, 58)
CREAM = (246, 241, 228)

im = Image.open(SRC).convert('RGBA')
W, H = im.size

# ── white → alpha (soft ramp) for the whole image ───────────────────────────
px = im.load()
alpha = Image.new('L', (W, H), 0)
ap = alpha.load()
for y in range(H):
    for x in range(W):
        r, g, b, _ = px[x, y]
        d = 255 - min(r, g, b)          # 0 for white, high for ink
        if d < 12: a = 0
        elif d > 44: a = 255
        else: a = int((d - 12) / 32 * 255)
        ap[x, y] = a
im.putalpha(alpha)

# ── content bbox + mark/wordmark split via RGB ink profile (proven) ─────────
rgb = Image.open(SRC).convert('RGB')
rp = rgb.load()
runs, run = [], None
for y in range(H):
    ink = any(min(rp[x, y]) < 240 for x in range(0, W, 2))
    if not ink:
        run = run or [y, y]; run[1] = y
    else:
        if run and run[1] - run[0] >= 6: runs.append(tuple(run))
        run = None
if run and run[1] - run[0] >= 6: runs.append(tuple(run))
inner = [r for r in runs if r[0] > 1 and r[1] < H - 2]  # drop edge margins
if inner:
    cut = (inner[-1][0] + inner[-1][1]) // 2
    mark_box = (0, 0, W, cut)
else:
    mark_box = (0, 0, W, H)
word_box = (0, cut if inner else 0, W, H)

mark = im.crop(mark_box)
print('mark box:', mark_box, 'size:', mark.size)

mark.resize((600, round(mark.size[1] * 600 / mark.size[0])), Image.LANCZOS).save('/tmp/mark600.png')
print('mark saved 600px')

def mark_on_tile(size, bg=CREAM, radius_ratio=0.225, fill_ratio=0.72, out=None):
    """Rounded tile + transparent mark centered (favicon / PWA / notifications)."""
    tile = Image.new('RGBA', (size, size), (0, 0, 0, 0))
    d = ImageDraw.Draw(tile)
    r = int(size * radius_ratio)
    d.rounded_rectangle([0, 0, size - 1, size - 1], radius=r, fill=bg + (255,))
    m = mark.copy()
    target = int(size * fill_ratio)
    m.thumbnail((target, target), Image.LANCZOS)
    tile.alpha_composite(m, ((size - m.size[0]) // 2, (size - m.size[1]) // 2))
    if out: tile.save(out)
    return tile

def mark_on_white(size, fill_ratio=0.72, out=None):
    """Full-bleed white bg + mark (apple-touch, PWA maskable)."""
    tile = Image.new('RGB', (size, size), (255, 255, 255))
    m = mark.copy()
    target = int(size * fill_ratio)
    m.thumbnail((target, target), Image.LANCZOS)
    m4 = Image.new('RGBA', m.size, (0, 0, 0, 0)); m4.alpha_composite(m)
    tile.paste(m4, ((size - m.size[0]) // 2, (size - m.size[1]) // 2), m4)
    if out: tile.save(out, 'PNG')
    return tile

# favicon + icons
mark_on_tile(256).resize((64, 64), Image.LANCZOS).save(PUB + 'favicon-64.png')
mark_on_tile(256).resize((32, 32), Image.LANCZOS).save('/tmp/fav32.png')
mark_on_tile(256).resize((16, 16), Image.LANCZOS).save('/tmp/fav16.png')
mark_on_tile(256).resize((48, 48), Image.LANCZOS).save('/tmp/fav48.png')
Image.open('/tmp/fav16.png').save(PUB + 'favicon.ico', sizes=[(16, 16), (32, 32), (48, 48)])
mark_on_tile(180, bg=(255, 255, 255), fill_ratio=0.78).save(PUB + 'apple-touch-icon.png')
mark_on_tile(192, bg=(255, 255, 255), fill_ratio=0.78).save(PUB + 'icon-192.png')
mark_on_tile(512, bg=(255, 255, 255), fill_ratio=0.78).save(PUB + 'icon-512.png')
mark_on_tile(192).save(PUB + 'logo-192.png')
mark_on_tile(512).save(PUB + 'logo-512.png')
mark_on_tile(512, bg=(255, 255, 255), fill_ratio=0.60).save(PUB + 'maskable-512.png')
mark_on_tile(512, bg=(255, 255, 255), fill_ratio=0.60).save(PUB + 'logo-maskable-512.png')

# ── SVG: cream rounded tile + embedded transparent mark (base64) ────────────
buf = io.BytesIO(); mark_on_tile(256).save(buf, 'PNG')
b64 = base64.b64encode(buf.getvalue()).decode()
svg = ('<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 256 256" width="256" height="256" role="img" aria-labelledby="nk-logo-title">\n'
       '  <title id="nk-logo-title">النخبة</title>\n'
       '  <image x="0" y="0" width="256" height="256" href="data:image/png;base64,' + b64 + '"/>\n'
       '</svg>\n')
open(PUB + 'nokhba-mark.svg', 'w', encoding='utf-8').write(svg)
open(PUB + 'favicon.svg', 'w', encoding='utf-8').write(svg)
print('svg written:', len(svg) // 1024, 'KB')

# ── og image 1200x630 — navy bg, cream tile + lockup wordmark ───────────────
og = Image.new('RGB', (1200, 630), NAVY)
d = ImageDraw.Draw(og)
for y in range(630):  # subtle vertical gradient
    t = y / 630
    d.line([(0, y), (1200, y)], fill=(int(11 + 10 * t), int(31 + 12 * t), int(58 + 16 * t)))
tile = mark_on_tile(360, bg=(255, 255, 255), fill_ratio=0.62)
og.paste(tile, (120, 135), tile)
# wordmark from the source logo's word region (navy on transparent → recolor cream)
word = im.crop(word_box)
walpha = word.split()[3]
wc = Image.new('RGBA', word.size, (246, 241, 228, 0))
wc.putalpha(walpha)
scale = 240 / wc.size[1]
wc = wc.resize((int(wc.size[0] * scale), 240), Image.LANCZOS)
og.paste(wc, (560, 195), wc)
sub = Image.new('RGBA', (600, 80), (0, 0, 0, 0))
og.save(PUB + 'og-image.png')
print('og-image saved 1200x630')
print('done')
