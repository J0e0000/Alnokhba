#!/usr/bin/env python3
"""Add 14 lucide icons (parsed geometry) to the app's single icon set."""
import json, re

ICONS = '/home/z/my-project/frontend/src/components/icons.jsx'
geom = json.load(open('/tmp/lucide_new_icons.json'))

def js_geom(g):
    parts = []
    if g.get('paths'):
        parts.append('paths: [' + ', '.join(f"'{p}'" for p in g['paths']) + ']')
    if g.get('circles'):
        parts.append('circles: [' + ', '.join(f'[{c[0]:g}, {c[1]:g}, {c[2]:g}]' for c in g['circles']) + ']')
    if g.get('rects'):
        parts.append('rects: [' + ', '.join(f'[{r[0]:g}, {r[1]:g}, {r[2]:g}, {r[3]:g}, {r[4]:g}]' for r in g['rects']) + ']')
    if g.get('lines'):
        parts.append('lines: [' + ', '.join(f'[{l[0]:g}, {l[1]:g}, {l[2]:g}, {l[3]:g}]' for l in g['lines']) + ']')
    return '{ ' + ', '.join(parts) + ' }'

ORDER = ['medal', 'lock', 'camera', 'sun', 'moon', 'briefcase', 'party-popper',
         'wrench', 'trash-2', 'star', 'book-open', 'user', 'info', 'refresh-cw']

src = open(ICONS, encoding='utf-8').read()
have = set(re.findall(r"^\s+'([a-z0-9-]+)':", src, re.M))
add = [n for n in ORDER if n not in have]
if not add:
    print('all present'); raise SystemExit
block = '\n  // unslop pass: remaining line icons (lucide geometry, same 24×24 stroke style)\n'
for n in add:
    block += f"  '{n}': {js_geom(geom[n])},\n"
anchor = 'export const IconNames'
assert anchor in src and block.strip()
src = src.replace(anchor, block + '\n' + anchor, 1)
open(ICONS, 'w', encoding='utf-8').write(src)
print('added:', ', '.join(add))
