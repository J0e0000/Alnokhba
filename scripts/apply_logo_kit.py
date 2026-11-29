#!/usr/bin/env python3
"""Apply the approved LOGO A kit to frontend/public/:
- copy kit dist files, build the universal nokhba-mark.svg (cream tile variant),
- update manifest.webmanifest (kit icons + navy theme), remove old raster logo files."""
import json, os, shutil

KIT = '/tmp/kit/extracted'
PUB = '/home/z/my-project/frontend/public'
NAVY, GOLD, CREAM = '#0B1F3A', '#C9A24B', '#F6F1E4'

# 1) straight copies from the kit
copies = {
    'dist/favicon.svg': 'favicon.svg',
    'dist/favicon.ico': 'favicon.ico',
    'dist/apple-touch-icon.png': 'apple-touch-icon.png',
    'dist/icon-192.png': 'icon-192.png',
    'dist/icon-512.png': 'icon-512.png',
    'dist/maskable-512.png': 'maskable-512.png',
}
for src, dst in copies.items():
    shutil.copyfile(os.path.join(KIT, src), os.path.join(PUB, dst))
    print('copied', dst)

# 2) universal site mark: cream tile (kit palette) + navy bowl + gold diamond
#    geometry verbatim from the kit's app-icon variant (translate 28.8 30.78, scale 1.984)
mark = f'''<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 256 256" width="256" height="256" role="img" aria-labelledby="nk-logo-title">
  <title id="nk-logo-title">النخبة</title>
  <rect width="256" height="256" rx="57.6" fill="{CREAM}"/>
  <g transform="translate(28.8 30.78) scale(1.984)">
    <path fill="{NAVY}" d="M10 49A40 40 0 0 0 90 49H68A18 18 0 0 1 32 49Z"/>
    <path fill="{GOLD}" d="M50 9L68 27L50 45L32 27Z"/>
  </g>
</svg>
'''
open(os.path.join(PUB, 'nokhba-mark.svg'), 'w').write(mark)
print('built nokhba-mark.svg (cream tile, navy bowl, gold diamond)')

# 3) manifest: keep app fields (start_url/scope/rtl), swap icons + theme to the kit
mpath = os.path.join(PUB, 'manifest.webmanifest')
man = json.load(open(mpath))
man['background_color'] = NAVY
man['theme_color'] = NAVY
man['icons'] = [
    {'src': '/icon-192.png', 'sizes': '192x192', 'type': 'image/png', 'purpose': 'any'},
    {'src': '/icon-512.png', 'sizes': '512x512', 'type': 'image/png', 'purpose': 'any'},
    {'src': '/maskable-512.png', 'sizes': '512x512', 'type': 'image/png', 'purpose': 'maskable'},
]
open(mpath, 'w').write(json.dumps(man, ensure_ascii=False, indent=2) + '\n')
print('manifest.webmanifest updated (kit icons, navy theme)')

# 4) retire the old-logo files (all references updated separately)
for old in ['favicon-64.png', 'logo-192.png', 'logo-512.png', 'logo-maskable-512.png']:
    p = os.path.join(PUB, old)
    if os.path.exists(p):
        os.remove(p)
        print('removed', old)
