#!/usr/bin/env python3
"""Portal screen-walk: opens every screen, verifies key copy, saves
screenshots at 390px for visual comparison with the approved renders."""
import json, time, os
from playwright.sync_api import sync_playwright

BASE = 'http://localhost:5199'
TOKEN = '8oj796jf0rnx26zx8rm4'
URL = f'{BASE}/qr/{TOKEN}'
OUT = '/tmp/portal-shots'
os.makedirs(OUT, exist_ok=True)

with sync_playwright() as p:
    b = p.chromium.launch()
    ctx = b.new_context(viewport={'width': 390, 'height': 844}, is_mobile=True, has_touch=True, locale='ar-EG')
    pg = ctx.new_page()
    errors = []
    pg.on('pageerror', lambda e: errors.append('pageerror: ' + str(e)[:200]))
    pg.on('console', lambda m: errors.append('console: ' + m.text[:200]) if m.type == 'error' else None)
    pg.goto(URL, wait_until='domcontentloaded', timeout=30000)
    time.sleep(4)
    out = {}

    def txt(): return pg.inner_text('body')

    # home → bottom nav present now
    out['home_nav'] = pg.evaluate("[...document.querySelectorAll('.nk-navitem span')].map(e=>e.textContent)")
    out['home_daycard'] = pg.evaluate("(() => { const t = document.querySelector('.nk-daycard .nk-title'); return t ? t.textContent : null })()")
    pg.screenshot(path=f'{OUT}/01-home.png', full_page=True)

    # homework screen
    pg.evaluate("[...document.querySelectorAll('.nk-navitem')].find(b=>b.textContent.includes('الواجبات')).click()")
    time.sleep(1.2)
    body = txt()
    out['homework'] = {'groups': [l for l in body.split('\n') if '· ' in l and ('موعده' in l or 'النهاردة' in l or 'الأسبوع' in l or 'اتسلّم' in l)][:5],
                       'has سلّم': 'سلّم' in body}
    pg.screenshot(path=f'{OUT}/02-homework.png', full_page=True)

    # submit screen (tap first سلّم row)
    if out['homework']['has سلّم']:
        try:
            pg.evaluate("[...document.querySelectorAll('.nk-row')].filter(r=>r.textContent.includes('سلّم'))[0]?.click()")
            time.sleep(1.2)
            body = txt()
            out['submit'] = {'title_bar': 'تسليم واجب' in body, 'questions': pg.evaluate("document.querySelectorAll('.nk-qcard').length"),
                             'block_btn': pg.evaluate("!!document.querySelector('.nk-btn.nk-block')"),
                             'no_bottom_nav': pg.evaluate("!document.querySelector('.nk-nav')")}
            pg.screenshot(path=f'{OUT}/03-submit.png', full_page=True)
            pg.evaluate("[...document.querySelectorAll('.nk-back')][0]?.click()")
            time.sleep(0.8)
        except Exception as e:
            out['submit'] = str(e)[:200]

    # results screen
    pg.evaluate("[...document.querySelectorAll('.nk-navitem')].find(b=>b.textContent.includes('النتائج')).click()")
    time.sleep(1.2)
    body = txt()
    out['results'] = {'has تقرير الشهر': 'تقرير الشهر' in body, 'result_cards': pg.evaluate("document.querySelectorAll('.nk-resultcard').length"),
                      'stat_strip': pg.evaluate("document.querySelectorAll('.nk-statcell').length")}
    pg.screenshot(path=f'{OUT}/04-results.png', full_page=True)

    # sessions screen
    pg.evaluate("[...document.querySelectorAll('.nk-navitem')].find(b=>b.textContent.includes('الحصص')).click()")
    time.sleep(1.2)
    body = txt()
    out['sessions'] = {'has اللي فاتت': 'اللي فاتت' in body, 'timeline_items': pg.evaluate("document.querySelectorAll('.nk-tl-item').length"),
                       'schedule_table': pg.evaluate("document.querySelectorAll('.nk-table tbody tr').length")}
    pg.screenshot(path=f'{OUT}/05-sessions.png', full_page=True)

    # back home → QR sheet
    pg.evaluate("[...document.querySelectorAll('.nk-navitem')].find(b=>b.textContent.includes('الرئيسية')).click()")
    time.sleep(1)
    pg.evaluate("[...document.querySelectorAll('.nk-row')].find(r=>r.textContent.includes('QR'))?.click()")
    time.sleep(1.5)
    out['qr_sheet'] = {'open': pg.evaluate("!!document.querySelector('.nk-sheet')"),
                       'has_copy': 'نسخ الرابط' in txt(),
                       'qr_img': pg.evaluate("!!document.querySelector('.nk-qr-frame img')")}
    pg.screenshot(path=f'{OUT}/06-qr-sheet.png')
    pg.keyboard.press('Escape')
    time.sleep(0.6)
    out['qr_sheet_closed_escape'] = pg.evaluate("!document.querySelector('.nk-sheet')")

    out['errors'] = errors[:8]
    b.close()

print(json.dumps(out, ensure_ascii=False, indent=1))
