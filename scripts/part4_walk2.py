#!/usr/bin/env python3
"""Part 4 acceptance walk v2 — toggles the app's OWN language button, then
walks every area at 1280 and 390 in both languages."""
import json, time
from playwright.sync_api import sync_playwright

BASE = 'http://localhost:5199'
EMAIL = 'joestudios99@gmail.com'
PASS = 'secret-pass-2026-qa'

def login(pg):
    pg.goto(f'{BASE}/?auth=login', wait_until='domcontentloaded', timeout=30000)
    time.sleep(2)
    pg.fill('input[type="email"]', EMAIL)
    pg.fill('input[type="password"]', PASS)
    pg.keyboard.press('Enter')
    time.sleep(6)

def set_lang(pg, to_en):
    pg.evaluate(f"(() => {{ const b=[...document.querySelectorAll('button')].find(x=>x.textContent.trim()==='{'EN' if to_en else 'ع'}'); if(b) {{ b.click(); return 'ok' }} return 'not-found' }})()")
    time.sleep(2.5)

def goto_area(pg, label):
    pg.evaluate(f"(() => {{ const el=[...document.querySelectorAll('.nka-railitem, .nka-tab')].find(x=>x.textContent.includes('{label}')); if(el) el.click(); }})()")
    time.sleep(1.8)

with sync_playwright() as p:
    b = p.chromium.launch()
    report = {}

    for lang, to_en in [('ar', False), ('en', True)]:
        for w, wh in [('1280', (1280, 900)), ('390', (390, 844))]:
            ctx = b.new_context(viewport={'width': wh[0], 'height': wh[1]}, is_mobile=(w == '390'),
                                locale='en-US' if to_en else 'ar-EG')
            pg = ctx.new_page()
            errs = []
            pg.on('pageerror', lambda e: errs.append(str(e)[:200]))
            login(pg)
            set_lang(pg, to_en)
            key = f'{lang}-{w}'
            rep = {}
            body = pg.inner_text('body')

            rep['crash_boundary'] = 'الصفحة دي وقعت' in body
            rep['header_date'] = next((seg.strip() for seg in body.split('|') if 'ديسمبر' in seg or 'December' in seg), '')[:60]
            rep['arabic_indic_digits'] = any(ch in body for ch in '٠١٢٣٤٥٦٧٨٩')
            rep['h_overflow'] = pg.evaluate("document.documentElement.scrollWidth - document.documentElement.clientWidth")

            areas = {}
            labels = ['الطلاب', 'الواجبات', 'التقارير', 'الإعدادات', 'الرسائل', 'الحصص'] if lang == 'ar' else \
                     ['Students', 'Homework', 'Reports', 'Settings', 'Messages', 'Sessions']
            for lb in labels:
                goto_area(pg, lb)
                areas[lb] = {
                    'crash': 'الصفحة دي وقعت' in pg.inner_text('body'),
                    'snip': pg.inner_text('body')[:120].replace('\n', ' | '),
                }
            # calls (المزيد sheet on mobile / not in rail)
            pg.evaluate("(() => { const el=[...document.querySelectorAll('.nka-tab, .nka-railitem')].find(x=>x.textContent.includes('المزيد') || x.textContent.includes('More')); if(el) el.click(); })()")
            time.sleep(1)
            pg.evaluate("(() => { const el=[...document.querySelectorAll('.nka-railitem')].find(x=>x.textContent.includes('المكالمات') || x.textContent.includes('Calls')); if(el) el.click(); })()")
            time.sleep(1.8)
            areas['calls'] = {'crash': 'الصفحة دي وقعت' in pg.inner_text('body'),
                              'snip': pg.inner_text('body')[:120].replace('\n', ' | ')}
            rep['areas'] = areas
            rep['errors'] = errs[:3]
            report[key] = rep
            ctx.close()

    # landing + features quick checks (AR)
    ctx = b.new_context(viewport={'width': 1280, 'height': 900}, locale='ar-EG')
    pg = ctx.new_page()
    pg.goto(f'{BASE}/', wait_until='domcontentloaded', timeout=30000)
    time.sleep(2.5)
    body = pg.inner_text('body')
    report['landing'] = {
        'date_updated': 'تحديث 9 ديسمبر 2026' in body,
        'stale_date': '26 نوفمبر' in body,
        'dot_glyph': '◉' in body,
        'plans_ok': 'الأساسية' in body and 'المتوسطة' in body and 'المتقدمة' in body and 'الأخير' not in body,
        'old_plan_names': ('الأوسط' in body) or ('الأخير' in body),
    }
    pg.goto(f'{BASE}/features', wait_until='domcontentloaded', timeout=30000)
    time.sleep(2.5)
    body2 = pg.inner_text('body')
    report['features'] = {
        'weekday_phrase': 'من الجمعة إلى الخميس' in body2,
        'old_arrow': 'الجمعة ← الخميس' in body2,
        'results_word': 'نتائج' in body2 and 'نتايج' not in body2,
    }
    ctx.close()
    b.close()

print(json.dumps(report, ensure_ascii=False, indent=1))
