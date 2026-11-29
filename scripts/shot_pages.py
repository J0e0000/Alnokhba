#!/usr/bin/env python3
"""unslop pass — before/after screenshots from the dev server (demo mode).
Usage: python3 shot_pages.py before|after"""
import os, sys, time
from playwright.sync_api import sync_playwright

TAG = sys.argv[1] if len(sys.argv) > 1 else 'before'
OUT = f'/tmp/unslop_shots/{TAG}'
os.makedirs(OUT, exist_ok=True)
BASE = 'http://localhost:3000'

with sync_playwright() as p:
    b = p.chromium.launch()
    pg = b.new_page(viewport={'width': 1280, 'height': 950})
    pg.goto(BASE, wait_until='networkidle')
    time.sleep(1.5)

    # ── landing → login gate (demo: any email + password >= 6) ──
    try:
        pg.locator('a:has-text("تسجيل الدخول"), button:has-text("تسجيل الدخول")').first.click(timeout=6000)
        time.sleep(1.5)
        print('login gate opened')
    except Exception as e:
        print('login button:', str(e)[:80])

    email = pg.locator('input[type="email"], input[name="email"], input[autocomplete="email"]').first
    if email.count() == 0:
        email = pg.locator('input:below(:text("البريد"))').first or pg.locator('input').first
    pw = pg.locator('input[type="password"]').first
    if email.count() and pw.count():
        email.fill('demo@alnokhba.app')
        pw.fill('demo123456')
        btn = pg.locator('button[type="submit"], button:has-text("دخول"), button:has-text("تسجيل الدخول")').first
        btn.click()
        time.sleep(3)
        print('logged in')
    else:
        print('no login gate found — continuing')

    # ── dismiss welcome popup (backdrop click at 12,12) ──
    try:
        pg.mouse.click(12, 12)
        time.sleep(1.2)
        pg.mouse.click(12, 12)
        time.sleep(0.8)
        print('popup dismissed')
    except Exception as e:
        print('popup dismiss:', e)

    pg.screenshot(path=f'{OUT}/00-home.png', full_page=False)

    # ── navigate to areas via sidebar buttons (Arabic labels) ──
    def goto_area(label, name):
        try:
            pg.locator(f'button:has-text("{label}")').first.click(timeout=6000)
            time.sleep(1.6)
            pg.screenshot(path=f'{OUT}/{name}.png', full_page=True)
            print(f'{name}: ok')
            return True
        except Exception as e:
            print(f'{name}: FAIL {str(e)[:90]}')
            return False

    goto_area('الطلاب', '10-students-leaderboard')
    goto_area('الحصص', '20-sessions')
    goto_area('الواجبات', '30-homework')
    goto_area('الامتحانات', '40-exams')
    goto_area('التقارير', '50-reports')
    goto_area('الإعدادات', '60-settings')

    b.close()
print('done →', OUT)
