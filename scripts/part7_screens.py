#!/usr/bin/env python3
"""Part 7 — regenerate all 6 marketing screenshots (public/screens/) from
demo mode so every shot shows the NEW logo in the rail/topbar + current UI.
Mirrors marketing/config.js SCREENS: dashboard/session/students/reports/
insights @1440x900 + mobile @390x844."""
import time
from playwright.sync_api import sync_playwright

BASE = 'http://localhost:5199'
OUT = '/home/z/my-project/frontend/public/screens/'

def login(pg):
    pg.goto(f'{BASE}/?auth=login', wait_until='domcontentloaded')
    time.sleep(3)
    pg.evaluate("localStorage.setItem('theme', 'light'); localStorage.setItem('nokhba_tour_done_v1', '1')")
    pg.reload(wait_until='domcontentloaded')
    time.sleep(2)
    pg.fill('input[type="email"]', 'demo@nokhba.test')
    pg.fill('input[type="password"]', 'demo123456')
    pg.keyboard.press('Enter')
    time.sleep(7)
    pg.keyboard.press('Escape')
    time.sleep(1.5)

def goto_area(pg, label):
    pg.evaluate(f"(() => {{ const el=[...document.querySelectorAll('.nka-railitem')].find(x=>x.textContent.includes('{label}')); if(el) el.click(); }})()")
    time.sleep(2.5)

with sync_playwright() as p:
    b = p.chromium.launch()
    ctx = b.new_context(viewport={'width': 1440, 'height': 900}, locale='ar-EG')
    pg = ctx.new_page()
    login(pg)
    shots = [('نظرة عامة', 'home-dashboard.png'),
             ('المجموعات', 'session-workspace.png'),
             ('الطلاب', 'students.png'),
             ('التقارير', 'reports.png'),
             ('الإعدادات', 'insights.png')]
    for label, fname in shots:
        goto_area(pg, label)
        pg.screenshot(path=OUT + fname)
        print('shot', fname)
    ctx.close()
    ctx = b.new_context(viewport={'width': 390, 'height': 844}, is_mobile=True, locale='ar-EG')
    pg = ctx.new_page()
    login(pg)
    pg.screenshot(path=OUT + 'mobile-attendance.png')
    print('shot mobile-attendance.png')
    ctx.close()
    b.close()
print('done')
