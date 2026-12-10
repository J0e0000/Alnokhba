#!/usr/bin/env python3
"""Regenerate EVERY device icon from the current logo mark (owner request:
the mark must be everywhere — phones, PCs, any device). Renders the shipped
SVG in headless Chromium so the pixels match the in-app logo exactly:

  any-icons (transparent corners) : icon-192/512, logo-192/512,
                                    apple-touch-icon(180), favicon-64
  maskable (navy bleed, safe zone): maskable-192/512, logo-maskable-512
  favicon.ico                     : multi-size from the 512 render
  favicon.svg                     : byte-copy of nokhba-mark.svg
  og-image.png                    : 1200x630 branded share card
"""
import asyncio
import shutil
import sys
from pathlib import Path

from PIL import Image
from playwright.async_api import async_playwright

PUB = Path('/home/z/my-project/frontend/public')
TMP = Path('/tmp/icons')
TMP.mkdir(exist_ok=True)
MARK = PUB / 'nokhba-mark.svg'

HTML_ANY = """<!doctype html><html><head><style>
html,body{{margin:0;background:transparent}}
#el{{width:{s}px;height:{s}px}} #el img{{width:100%;height:100%;display:block}}
</style></head><body><div id="el"><img src="file://{mark}"></div></body></html>"""

HTML_MASKABLE = """<!doctype html><html><head><style>
html,body{{margin:0}}
#el{{width:{s}px;height:{s}px;background:#0B1F3A;display:grid;place-items:center}}
#el img{{width:62%;height:62%;display:block}}
</style></head><body><div id="el"><img src="file://{mark}"></div></body></html>"""

HTML_OG = """<!doctype html><html dir="rtl"><head><meta charset="utf-8">
<link href="https://fonts.googleapis.com/css2?family=Cairo:wght@700;900&display=swap" rel="stylesheet">
<style>
html,body{{margin:0}}
#el{{width:1200px;height:630px;background:linear-gradient(135deg,#0B1F3A 0%,#16365F 100%);
    display:flex;flex-direction:column;align-items:center;justify-content:center;gap:20px;position:relative}}
#el::before{{content:'';position:absolute;inset:26px;border:1.5px solid rgba(201,162,75,.5);border-radius:24px}}
#el img{{width:150px;height:150px;border-radius:34px;box-shadow:0 18px 44px rgba(0,0,0,.35)}}
h1{{margin:0;font-family:'Cairo',sans-serif;font-weight:900;font-size:66px;color:#fff}}
p{{margin:0;font-family:'Cairo',sans-serif;font-weight:700;font-size:26px;color:#C9A24B}}
</style></head><body><div id="el">
<img src="file://{mark}"><h1>النخبة</h1><p>إدارة الحصص الذكية</p>
</div></body></html>"""


async def render(browser, html, out, w, h, transparent):
    (TMP / 'cur.html').write_text(html, encoding='utf-8')
    page = await browser.new_page(viewport={'width': w, 'height': h})
    await page.goto(f'file://{TMP}/cur.html')
    await page.wait_for_timeout(500)
    await page.locator('#el').screenshot(path=str(out), omit_background=transparent)
    await page.close()


async def main():
    async with async_playwright() as p:
        browser = await p.chromium.launch()
        any_html = lambda s: HTML_ANY.format(s=s, mark=MARK)
        mask_html = lambda s: HTML_MASKABLE.format(s=s, mark=MARK)
        jobs = [
            (any_html(512), PUB / 'icon-512.png', 512, 512, True),
            (any_html(192), PUB / 'icon-192.png', 192, 192, True),
            (any_html(512), PUB / 'logo-512.png', 512, 512, True),
            (any_html(192), PUB / 'logo-192.png', 192, 192, True),
            (any_html(180), PUB / 'apple-touch-icon.png', 180, 180, True),
            (any_html(64), PUB / 'favicon-64.png', 64, 64, True),
            (any_html(256), TMP / 'ico-src.png', 256, 256, True),
            (mask_html(512), PUB / 'maskable-512.png', 512, 512, False),
            (mask_html(192), PUB / 'maskable-192.png', 192, 192, False),
            (mask_html(512), PUB / 'logo-maskable-512.png', 512, 512, False),
        ]
        for html, out, w, h, tr in jobs:
            await render(browser, html, out, w, h, tr)
        og_html = HTML_OG.format(mark=MARK)
        await render(browser, og_html, PUB / 'og-image.png', 1200, 630, False)
        await browser.close()

    # favicon.ico from the crisp 256 render
    Image.open(TMP / 'ico-src.png').save(
        PUB / 'favicon.ico', format='ICO',
        sizes=[(16, 16), (24, 24), (32, 32), (48, 48), (64, 64), (128, 128), (256, 256)],
    )
    shutil.copyfile(MARK, PUB / 'favicon.svg')

    # verify every produced file
    ok = True
    for f in ['icon-192.png', 'icon-512.png', 'logo-192.png', 'logo-512.png',
              'apple-touch-icon.png', 'favicon-64.png', 'maskable-192.png',
              'maskable-512.png', 'logo-maskable-512.png', 'og-image.png',
              'favicon.ico', 'favicon.svg']:
        path = PUB / f
        if not path.exists() or path.stat().st_size == 0:
            print(f'MISSING/EMPTY: {f}')
            ok = False
            continue
        if f.endswith('.png'):
            im = Image.open(path).convert('RGB')
            hist = im.histogram()
            nonwhite = 1 - hist[255] / sum(hist) if len(hist) == 768 else -1
            print(f'{f}: {im.size} non-blank-ratio={nonwhite:.3f}')
        else:
            print(f'{f}: {path.stat().st_size} bytes')
    print('OK' if ok else 'FAILED')
    sys.exit(0 if ok else 1)


asyncio.run(main())
