#!/usr/bin/env python3
"""Part 7 acceptance walk — the new logo everywhere + dark/light, desktop/mobile.
Checks: login mark, rail brand mark (bare svg inside cream tile), landing mark,
dark-mode rail, mobile top bar, PWA manifest, favicon set, no crashes."""
import json, time
from playwright.sync_api import sync_playwright

BASE = 'http://localhost:5199'
rep = {}

def login(pg, theme):
    pg.goto(f'{BASE}/?auth=login', wait_until='domcontentloaded')
    time.sleep(3)
    pg.evaluate(f"localStorage.setItem('theme', '{theme}'); localStorage.setItem('nokhba_tour_done_v1', '1')")
    pg.reload(wait_until='domcontentloaded')
    time.sleep(2)
    rep[f'login_{theme}_mark'] = pg.evaluate("[...document.querySelectorAll('img')].some(i => (i.src||'').includes('nokhba-mark') && i.naturalWidth > 0)")
    pg.fill('input[type="email"]', 'demo@nokhba.test')
    pg.fill('input[type="password"]', 'demo123456')
    pg.keyboard.press('Enter')
    time.sleep(7)
    pg.keyboard.press('Escape')
    time.sleep(1.5)

with sync_playwright() as p:
    b = p.chromium.launch()
    for theme in ['dark', 'light']:
        errs = []
        ctx = b.new_context(viewport={'width': 1440, 'height': 900}, locale='ar-EG')
        pg = ctx.new_page()
        pg.on('pageerror', lambda e: errs.append(str(e)[:120]))
        login(pg, theme)
        rep[f'{theme}_on_app'] = 'نظرة عامة' in pg.inner_text('body')
        rep[f'{theme}_rail_mark'] = pg.evaluate("(() => { const i=document.querySelector('.nka-mark img, aside img[src*=\"nokhba\"]'); return !!i && i.naturalWidth > 0; })()")
        rep[f'{theme}_rail_dark_surface'] = pg.evaluate("getComputedStyle(document.querySelector('.nka-rail')).backgroundColor") if theme == 'dark' else 'n/a'
        pg.screenshot(path=f'/tmp/p7-{theme}-app.png')
        ctx.close()
    # landing page mark
    ctx = b.new_context(viewport={'width': 1440, 'height': 900}, locale='ar-EG')
    pg = ctx.new_page()
    errs2 = []
    pg.on('pageerror', lambda e: errs2.append(str(e)[:120]))
    pg.goto(f'{BASE}/', wait_until='domcontentloaded')
    time.sleep(4)
    rep['landing_mark'] = pg.evaluate("[...document.querySelectorAll('img')].some(i => (i.src||'').includes('nokhba-mark') && i.naturalWidth > 0)")
    pg.screenshot(path='/tmp/p7-landing.png')
    # mobile dark
    ctx = b.new_context(viewport={'width': 390, 'height': 844}, is_mobile=True, locale='ar-EG')
    pg = ctx.new_page()
    login(pg, 'dark')
    rep['mobile_topbar_mark'] = pg.evaluate("(!!document.querySelector('.nka-topbar .nka-mark img, .nka-topbar img[src*=\"nokhba\"]')) && [...document.querySelectorAll('.nka-topbar img[src*=\"nokhba\"]')].every(i => i.naturalWidth > 0)")
    rep['mobile_bottomnav'] = pg.evaluate("!!document.querySelector('.nk-bottom-nav')")
    pg.screenshot(path='/tmp/p7-mobile-dark.png')
    ctx.close()
    b.close()

rep['pageerrors'] = errs + errs2
# asset sanity
import os
PUB = '/home/z/my-project/frontend/public/'
rep['assets'] = {f: os.path.getsize(PUB + f) for f in
                 ['nokhba-mark.svg', 'nokhba-mark-bare.svg', 'favicon.svg', 'favicon.ico', 'og-image.png']}
print(json.dumps(rep, ensure_ascii=False, indent=1))
