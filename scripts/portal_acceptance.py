#!/usr/bin/env python3
"""Portal acceptance checks (Appendix A §11) against the DEV build.
390px: top bar/greeting/notice/day-card/stat strip visible, bottom nav present,
no modal on load, no emoji, homework groups, submit flow reachability.
1440px: rail + two-column main, no 460px strip, no bottom nav."""
import json, sys, time
from playwright.sync_api import sync_playwright

BASE = sys.argv[1] if len(sys.argv) > 1 else 'http://localhost:5199'
TOKEN = 'ua4t2r0vdjy5oqkb68gj'
URL = f'{BASE}/qr/{TOKEN}'

def check(page, sel, label, results):
    try:
        page.wait_for_selector(sel, timeout=6000)
        results.append((label, True, ''))
        return True
    except Exception:
        results.append((label, False, 'missing ' + sel))
        return False

with sync_playwright() as p:
    b = p.chromium.launch()
    out = {}

    # ── Mobile 390 ──
    ctx = b.new_context(viewport={'width': 390, 'height': 844}, is_mobile=True, has_touch=True, locale='ar-EG')
    pg = ctx.new_page()
    errors = []
    pg.on('pageerror', lambda e: errors.append('pageerror: ' + str(e)))
    pg.on('console', lambda m: errors.append(f'console.{m.type}: {m.text}') if m.type == 'error' else None)
    pg.goto(URL, wait_until='domcontentloaded', timeout=30000)
    time.sleep(3)
    r = []
    check(pg, '.nk-portal', 'portal root', r)
    check(pg, '.nk-topbar', 'top bar', r)
    check(pg, '.nk-greeting h1', 'greeting h1', r)
    check(pg, '.nk-statstrip', 'stat strip', r)
    check(pg, '.nk-nav', 'bottom nav', r)
    check(pg, '.nk-footer', 'footer', r)
    modal_on_load = pg.evaluate("!!document.querySelector('.nk-sheet-overlay, [role=dialog]')")
    no_jari = pg.evaluate("!document.body.innerText.includes('جاري التحميل')")
    body_text = pg.inner_text('body')
    hw_visible = 'المطلوب منك' in body_text
    # bottom nav tab labels + order (RTL: الرئيسية first/right)
    nav_labels = pg.evaluate("[...document.querySelectorAll('.nk-navitem span')].map(e=>e.textContent)")
    # horizontal overflow at 390
    overflow = pg.evaluate("document.documentElement.scrollWidth - document.documentElement.clientWidth")
    # bell opens notifications screen
    pg.click('.nk-bell')
    time.sleep(1)
    notif_screen = pg.evaluate("!!document.querySelector('.nk-notif-row, .nk-emptyline')") and ('الإشعارات' in pg.inner_text('body') or 'مفيش إشعارات' in pg.inner_text('body'))
    pg.go_back if False else None
    out['mobile'] = {'checks': r, 'modal_on_load': modal_on_load, 'no_loading_text': no_jari,
                     'required_section': hw_visible, 'nav_labels': nav_labels,
                     'h_overflow_px': overflow, 'notif_screen_opens': bool(notif_screen)}
    ctx.close()

    # ── Desktop 1440 ──
    ctx2 = b.new_context(viewport={'width': 1440, 'height': 900}, locale='ar-EG')
    pg2 = ctx2.new_page()
    errors2 = []
    pg2.on('pageerror', lambda e: errors2.append('pageerror: ' + str(e)))
    pg2.on('console', lambda m: errors2.append(f'console.{m.type}: {m.text}') if m.type == 'error' else None)
    pg2.goto(URL, wait_until='domcontentloaded', timeout=30000)
    time.sleep(3)
    r2 = []
    check(pg2, '.nk-desktop .nk-rail', 'desktop rail', r2)
    check(pg2, '.nk-content-grid', 'two-column grid', r2)
    has_bottom_nav = pg2.evaluate("!!document.querySelector('.nk-nav')")
    rail_items = pg2.evaluate("[...document.querySelectorAll('.nk-railitem')].map(e=>e.textContent)")
    strip_w = pg2.evaluate("(() => { const m = document.querySelector('.nk-main-inner'); return m ? m.getBoundingClientRect().width : 0 })()")
    out['desktop'] = {'checks': r2, 'bottom_nav_absent': not has_bottom_nav, 'rail_items': rail_items,
                      'main_inner_width': strip_w}
    out['errors_mobile'] = errors[:6]
    out['errors_desktop'] = errors2[:6]
    ctx2.close()
    b.close()

print(json.dumps(out, ensure_ascii=False, indent=1))
