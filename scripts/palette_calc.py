#!/usr/bin/env python3
"""Compute the LOGO A palette ramp with verified WCAG contrast."""

def srgb(c):
    c = c / 255
    return c / 12.92 if c <= 0.04045 else ((c + 0.055) / 1.055) ** 2.4

def lum(hx):
    hx = hx.lstrip('#')
    r, g, b = (int(hx[i:i+2], 16) for i in (0, 2, 4))
    return 0.2126 * srgb(r) + 0.7152 * srgb(g) + 0.0722 * srgb(b)

def cr(a, b):
    l1, l2 = sorted((lum(a), lum(b)), reverse=True)
    return (l1 + 0.05) / (l2 + 0.05)

def mix(hx, other, t):
    hx, other = hx.lstrip('#'), other.lstrip('#')
    a = [int(hx[i:i+2], 16) for i in (0, 2, 4)]
    b = [int(other[i:i+2], 16) for i in (0, 2, 4)]
    m = [round(a[i] + (b[i] - a[i]) * t) for i in range(3)]
    return '#%02x%02x%02x' % tuple(m)

NAVY, GOLD, CREAM = '#0b1f3a', '#c9a24b', '#f6f1e4'
WHITE = '#ffffff'

print('== key pairs ==')
pairs = [
    ('navy on white', NAVY, WHITE), ('navy on cream', NAVY, CREAM),
    ('gold on navy(bg #0b1f3a)', GOLD, NAVY),
    ('gold C9A24B on white', GOLD, WHITE), ('gold C9A24B on cream', GOLD, CREAM),
]
for name, a, b in pairs:
    print(f'{name}: {cr(a,b):.2f}:1')

print()
print('== gold-as-text on light: darken C9A24B toward #5a3d00 (keep hue) ==')
for t in (0.35, 0.40, 0.45, 0.50, 0.55, 0.60):
    h = mix(GOLD, '#5a3d00', t)
    print(f'mix {t:.2f} → {h}  on white {cr(h, WHITE):.2f}:1  on cream {cr(h, CREAM):.2f}:1  on #fff4e5-ish {cr(h, mix(CREAM, WHITE, 0.55)):.2f}:1')

print()
print('== gold ramp (marketing nk-* replacement) ==')
base = GOLD
for name, h in [
    ('gold-50 (bg chip)', mix(CREAM, WHITE, 0.45)),
    ('gold-100', mix(base, CREAM, 0.55)),
    ('gold-200', mix(base, CREAM, 0.30)),
    ('gold-300', mix(base, WHITE, 0.18)),
    ('gold-400 = C9A24B', base),
    ('gold-500 (hover)', mix(base, '#8a6d1f', 0.35)),
    ('gold-600 (deep)', mix(base, '#5a3d00', 0.45)),
    ('gold-700', mix(base, '#5a3d00', 0.60)),
    ('gold-950 (ink on gold bg)', '#1d1503'),
]:
    print(f'{name}: {h}  on-white {cr(h, WHITE):.2f}:1  on-cream {cr(h, CREAM):.2f}:1')

print()
print('== dark theme navy steps (page bg / card / raised) ==')
for name, h in [
    ('deepest (sidebar) #0a1526', '#0a1526'),
    ('page bg #0d1a30', '#0d1a30'),
    ('card #12213c', '#12213c'),
    ('raised #1a2c4d', '#1a2c4d'),
]:
    print(f'{name}: fg #e9eef8 → {cr("#e9eef8", h):.2f}:1 · muted #a9b6cd → {cr("#a9b6cd", h):.2f}:1 · gold text → {cr(GOLD, h):.2f}:1')

print()
print('== cream-tinted light surfaces ==')
for name, h in [
    ('app bg #f6f1e4', CREAM),
    ('card #fdfbf5', mix(CREAM, WHITE, 0.80)),
    ('raised/input #efe9db', mix(CREAM, '#9a8f76', 0.12)),
    ('surface-container #f8f4ea', mix(CREAM, WHITE, 0.55)),
    ('container-high #f0e9d8', mix(CREAM, '#9a8f76', 0.20)),
    ('container-highest #e7dfc9', mix(CREAM, '#9a8f76', 0.35)),
]:
    print(f'{name}: {h}  fg #1a2338 → {cr("#1a2338", h):.2f}:1 · navy #0b1f3a → {cr(NAVY, h):.2f}:1')

print()
print('== text-gold check on chosen light bg/cream card ==')
for t in (0.45, 0.50, 0.55):
    h = mix(GOLD, '#5a3d00', t)
    print(f'text-gold candidate {h}: on card #fdfbf5 {cr(h, mix(CREAM, WHITE, 0.80)):.2f}:1 · on raised #efe9db {cr(h, mix(CREAM, "#9a8f76", 0.12)):.2f}:1')

print()
print('== off-white primary btn on dark (per unslop tokens) ==')
print(f'#e9eef8 bg, navy text: {cr(NAVY, "#e9eef8"):.2f}:1')
