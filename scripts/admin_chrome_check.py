#!/usr/bin/env python3
"""Admin chrome acceptance (Part 1 §2) — login as the test teacher, walk the
new rail/bottom bar, the queue and sessionsList areas, at 390 and 1440."""
import json, time
from playwright.sync_api import sync_playwright

BASE = 'http://localhost:5199'
EMAIL = 'joestudios99@gmail.com'
PASS = 'secret-pass-2026-qa'

def login(pg):
    pg.goto(f'{BASE}/?auth=login', wait_until='domcontentloaded', timeout=30000)
    time.sleep(2)
    pg.fill('input[type="email"], input[name="email"]', EMAIL)
    pg.fill('input[type="password"], input[name="password"]', PASS)
    pg.keyboard.press('Enter')
    time.sleep(6)

with sync_playwright() as p:
    b = p.chromium.launch()
    out = {}

    # ── Mobile 390 ──
    ctx = b.new_context(viewport={'width': 390, 'height': 844}, is_mobile=True, has_touch=True, locale='ar-EG')
    pg = ctx.new_page()
    errs = []
    pg.on('pageerror', lambda e: errs.append(str(e)[:150]))
    login(pg)
    out['mobile_logged_in'] = pg.evaluate("!!document.querySelector('.nk-bottom-nav, .nka-bottombar-inner')")
    out['tabs'] = pg.evaluate("[...document.querySelectorAll('.nka-tab span')].map(e=>e.textContent)")
    # المزيد sheet
    more_btn = pg.evaluate("[...document.querySelectorAll('.nka-tab')].some(b=>b.textContent.includes('المزيد'))")
    out['more_tab'] = more_btn
    if more_btn:
        pg.evaluate("[...document.querySelectorAll('.nka-tab')].find(b=>b.textContent.includes('المزيد')).click()")
        time.sleep(0.8)
        out['more_items'] = pg.evaluate("[...document.querySelectorAll('[aria-label=\"المزيد\"] .nka-railitem span')].map(e=>e.textContent)")
        pg.evaluate("[...document.querySelectorAll('[aria-label=\"المزيد\"] .nka-bellbtn')][0]?.click()")
        time.sleep(0.5)
    # الرسائل tab → queue area
    pg.evaluate("[...document.querySelectorAll('.nka-tab')].find(b=>b.textContent.includes('الرسائل'))?.click()")
    time.sleep(2.5)
    out['queue_area'] = {'h1': pg.evaluate("document.querySelector('.nka-pagehead h1')?.textContent"),
                         'empty_state': 'مفيش رسايل' in pg.inner_text('body') or 'طابور' in pg.inner_text('body')}
    pg.screenshot(path='/tmp/admin-shots/01-queue-mobile.png', full_page=True)
    # الحصص tab → sessions list
    pg.evaluate("[...document.querySelectorAll('.nka-tab')].find(b=>b.textContent.includes('الحصص'))?.click()")
    time.sleep(2.5)
    out['sessions_area'] = {'h1': pg.evaluate("document.querySelector('.nka-pagehead h1')?.textContent"),
                            'today_or_empty': pg.inner_text('body')[:200].replace('\n', ' | ')}
    pg.screenshot(path='/tmp/admin-shots/02-sessions-mobile.png', full_page=True)
    out['mobile_errors'] = errs[:5]
    ctx.close()

    # ── Desktop 1440 ──
    ctx2 = b.new_context(viewport={'width': 1440, 'height': 900}, locale='ar-EG')
    pg2 = ctx2.new_page()
    errs2 = []
    pg2.on('pageerror', lambda e: errs2.append(str(e)[:150]))
    login(pg2)
    out['rail_items'] = pg2.evaluate("[...document.querySelectorAll('.nka-railitem span')].map(e=>e.textContent)")
    out['teacher_card'] = pg2.evaluate("!!document.querySelector('.nka-railteacher')")
    pg2.evaluate("[...document.querySelectorAll('.nka-railitem')].find(b=>b.textContent.includes('الرسائل'))?.click()")
    time.sleep(2.5)
    out['desktop_queue_h1'] = pg2.evaluate("document.querySelector('.nka-pagehead h1')?.textContent")
    pg2.screenshot(path='/tmp/admin-shots/03-queue-desktop.png', full_page=True)
    out['desktop_errors'] = errs2[:5]
    ctx2.close()
    b.close()

print(json.dumps(out, ensure_ascii=False, indent=1))
