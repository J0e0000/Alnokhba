#!/usr/bin/env python3
"""Part 4 acceptance walk — AR and EN at 1280 and 390, every area.
Checks the brief's specific requirements per page and reports findings."""
import json, time
from playwright.sync_api import sync_playwright

BASE = 'http://localhost:5199'
EMAIL = 'joestudios99@gmail.com'
PASS = 'secret-pass-2026-qa'
OUT = '/tmp/p4-shots'

def login(pg, lang_click=False):
    pg.goto(f'{BASE}/?auth=login', wait_until='domcontentloaded', timeout=30000)
    time.sleep(2)
    pg.fill('input[type="email"]', EMAIL)
    pg.fill('input[type="password"]', PASS)
    pg.keyboard.press('Enter')
    time.sleep(6)

with sync_playwright() as p:
    b = p.chromium.launch()
    report = {}

    for lang in ['ar', 'en']:
        for w, wh in [('1280', (1280, 900)), ('390', (390, 844))]:
            ctx = b.new_context(viewport={'width': wh[0], 'height': wh[1]}, is_mobile=(w == '390'), locale='ar-EG' if lang == 'ar' else 'en-US')
            pg = ctx.new_page()
            errs = []
            pg.on('pageerror', lambda e: errs.append(str(e)[:120]))
            login(pg)
            key = f'{lang}-{w}'
            rep = {'errors': []}

            body = pg.inner_text('body')
            # item 1: AR mode must not show stray English labels
            if lang == 'ar':
                rep['stray_homework_hub'] = 'HOMEWORK HUB' in body
                rep['stray_switch_dark'] = pg.evaluate("[...document.querySelectorAll('button')].some(b => (b.getAttribute('aria-label')||'').includes('Switch to'))")
            else:
                # EN mode: stage/day names should be English
                rep['ar_day_leak'] = any(wd in body for wd in ['الإثنين', 'الأحد · '])
            # item 1: leaderboard term
            rep['lb_term_ok'] = ('قائمة المتصدرين' in body) if lang == 'ar' else ('Leaderboard' in body or 'قائمة' not in body)
            # overflow
            rep['h_overflow'] = pg.evaluate("document.documentElement.scrollWidth - document.documentElement.clientWidth")

            # walk areas via the rail (desktop) or tabs+more (mobile)
            nav_clicks = [
                ('students', 'الطلاب' if lang == 'ar' else 'Students'),
                ('homework', 'الواجبات' if lang == 'ar' else 'Homework'),
                ('reports', 'التقارير' if lang == 'ar' else 'Reports'),
                ('settings', 'الإعدادات' if lang == 'ar' else 'Settings'),
                ('queue', 'الرسائل' if lang == 'ar' else 'Messages'),
                ('sessionsList', 'الحصص' if lang == 'ar' else 'Sessions'),
                ('calls', 'المكالمات' if lang == 'ar' else 'Calls'),
            ]
            area_texts = {}
            for area, label in nav_clicks:
                try:
                    pg.evaluate(f"(() => {{ const el = [...document.querySelectorAll('.nka-railitem, .nka-tab')].find(x => x.textContent.includes('{label}')); if (el) el.click(); }})()")
                    time.sleep(1.6)
                    area_texts[area] = pg.inner_text('body')[:400]
                except Exception:
                    area_texts[area] = ''
            rep['areas'] = {k: v[:80].replace('\n', ' | ') for k, v in area_texts.items()}
            rep['errors'] = errs[:4]
            report[key] = rep
            pg.screenshot(path=f'{OUT}/{key}-overview.png')
            ctx.close()

    # portal checks (AR) — greeting hamza + overflow + footer
    ctx = b.new_context(viewport={'width': 390, 'height': 844}, is_mobile=True, locale='ar-EG')
    pg = ctx.new_page()
    pg.goto(f'{BASE}/qr/8oj796jf0rnx26zx8rm4', wait_until='domcontentloaded', timeout=30000)
    time.sleep(4)
    pbody = pg.inner_text('body')
    report['portal'] = {
        'greeting_ahlan_hamza': 'أهلًا' in pbody,
        'greeting_old': 'أهلاً' in pbody,
        'footer': pg.evaluate("document.querySelector('.nk-footer')?.textContent"),
        'h_overflow': pg.evaluate("document.documentElement.scrollWidth - document.documentElement.clientWidth"),
        'weekday_alef': 'الإثنين' in pbody,
    }
    ctx.close()
    b.close()

print(json.dumps(report, ensure_ascii=False, indent=1))
