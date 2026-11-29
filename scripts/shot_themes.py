#!/usr/bin/env python3
"""Recolor pass — before/after screenshots in BOTH light and dark themes.
Usage: python3 shot_themes.py before|after"""
import os, sys, time
from playwright.sync_api import sync_playwright

TAG = sys.argv[1] if len(sys.argv[1:]) else 'before'
BASE = 'http://localhost:3000'
OUT = f'/tmp/unslop_shots/{TAG}'
os.makedirs(OUT, exist_ok=True)

AREAS = [
    ('الطلاب', '10-students'),
    ('التقارير', '50-reports'),
    ('الإعدادات', '60-settings'),
]

with sync_playwright() as p:
    b = p.chromium.launch()
    pg = b.new_page(viewport={'width': 1280, 'height': 950})
    pg.goto(BASE, wait_until='networkidle')
    time.sleep(1.5)

    # login gate (demo: any email + password >= 6)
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
        pg.locator('button[type="submit"], button:has-text("دخول"), button:has-text("تسجيل الدخول")').first.click()
        time.sleep(3)
        print('logged in')
    else:
        print('no login gate found — continuing')

    # dismiss welcome popup
    try:
        pg.mouse.click(12, 12); time.sleep(1.2)
        pg.mouse.click(12, 12); time.sleep(0.8)
        print('popup dismissed')
    except Exception as e:
        print('popup dismiss:', e)

    for theme in ('light', 'dark'):
        pg.evaluate(f"localStorage.setItem('theme','{theme}')")
        pg.reload(wait_until='networkidle')
        time.sleep(1.5)
        try:
            pg.mouse.click(12, 12); time.sleep(0.6)  # popup may reappear after reload
        except Exception:
            pass
        pg.screenshot(path=f'{OUT}/{theme}-00-home.png', full_page=False)
        for label, name in AREAS:
            try:
                pg.locator(f'button:has-text("{label}")').first.click(timeout=6000)
                time.sleep(1.6)
                pg.screenshot(path=f'{OUT}/{theme}-{name}.png', full_page=True)
                print(f'{theme}-{name}: ok')
            except Exception as e:
                print(f'{theme}-{name}: FAIL {str(e)[:90]}')
    b.close()
print('done →', OUT)
