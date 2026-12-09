#!/usr/bin/env python3
"""Part 5 acceptance walk — DEMO MODE (no test account touched).
Verifies: reduced tabs, merged Exams&Homework list+filter+create chooser,
group sessions panel in Settings, redirects, new logo everywhere."""
import json, time
from playwright.sync_api import sync_playwright

BASE = 'http://localhost:5199'
report = {}

def walk(pg, lang, width, height, mobile):
    rep = {}
    errs = []
    pg.on('pageerror', lambda e: errs.append(str(e)[:150]))
    ar = lang == 'ar'
    pg.goto(f'{BASE}/?auth=login', wait_until='domcontentloaded', timeout=30000)
    time.sleep(4)
    # login page: new logo present?
    rep['login_logo_img'] = pg.evaluate("[...document.querySelectorAll('img')].some(i => (i.src||'').includes('nokhba-mark'))")
    # demo mode: any email + password ≥6 chars signs in (demoClient bridge)
    email_inp = pg.locator('input[type="email"]').first
    pass_inp = pg.locator('input[type="password"]').first
    try:
        email_inp.fill('demo@nokhba.test', timeout=4000)
        pass_inp.fill('demo123456', timeout=4000)
        pg.keyboard.press('Enter')
        time.sleep(5)
    except Exception:
        pass
    body = pg.inner_text('body')
    if 'بيئة تجريبية' not in body and not mobile:
        # maybe still on login — look for demo path
        rep['on_app'] = False
    rep['on_app'] = 'بيئة تجريبية' in body or 'نظرة عامة' in body

    # nav assertions
    nav_txt = pg.evaluate("[...document.querySelectorAll('.nka-railitem, .nka-tab')].map(b => b.textContent.trim())")
    rep['nav_items'] = nav_txt
    rep['no_removed_tabs'] = not any(('الحصص' in t and 'النهاردة' not in t) or 'الرسائل' in t or (t.strip() in ('الواجبات', 'الامتحانات')) for t in nav_txt)
    rep['merged_tab'] = any('الاختبارات والواجبات' in t for t in nav_txt)

    # logo in header rail
    rep['rail_logo_new'] = pg.evaluate("!!document.querySelector('img[src*=\"nokhba-mark\"]')")

    # open merged area
    pg.evaluate(f"(() => {{ const el=[...document.querySelectorAll('.nka-railitem, .nka-tab')].find(x=>x.textContent.includes('الاختبارات والواجبات') || x.textContent.includes('Exams')); if(el) el.click(); }})()")
    time.sleep(2)
    rep['merged_area'] = {
        'crash': 'الصفحة دي وقعت' in pg.inner_text('body'),
        'has_filter': pg.evaluate("!!document.querySelector('[aria-pressed]')"),
        'create_btn': pg.evaluate("[...document.querySelectorAll('button')].some(b => b.textContent.includes('إنشاء جديد') || b.textContent.includes('Create new'))"),
    }
    # click create → chooser
    pg.evaluate("(() => { const b=[...document.querySelectorAll('button')].find(x => x.textContent.includes('إنشاء جديد') || x.textContent.includes('Create new')); if(b) b.click(); })()")
    time.sleep(1)
    rep['chooser'] = pg.evaluate("!!document.querySelector('[role=\"dialog\"]') && document.body.innerText.includes('اختبار مستقل')")
    # choose homework → builder opens?
    pg.evaluate("(() => { const b=[...document.querySelector('[role=\"dialog\"]') ? [...document.querySelectorAll('[role=\"dialog\"] button')] : []].find(x => x.textContent.includes('واجب جديد') || x.textContent.includes('New homework')); if(b) b.click(); })()")
    time.sleep(2)
    rep['hw_builder_opens'] = 'الصفحة دي وقعت' not in pg.inner_text('body')
    pg.evaluate("(() => { const b=[...document.querySelectorAll('button')].find(x => (x.getAttribute('aria-label')||'').includes('تراجع') || x.textContent.includes('رجوع')); if(b) b.click(); })()")
    time.sleep(1.5)

    # settings → groups → sessions panel
    pg.evaluate(f"(() => {{ const el=[...document.querySelectorAll('.nka-railitem, .nka-tab')].find(x=>x.textContent.includes('المجموعات') || x.textContent.includes('Groups')); if(el) el.click(); }})()")
    time.sleep(2)
    rep['groups_in_settings'] = 'المجموعات والجدول' in pg.inner_text('body') or 'Groups & weekly' in pg.inner_text('body')
    # click the calendar toggle on the first group row
    pg.evaluate("(() => { const b=[...document.querySelectorAll('button')].find(x => (x.title||'').includes('حصص المجموعة') || (x.title||'').includes('Group sessions')); if(b) b.click(); })()")
    time.sleep(1.2)
    panel = pg.inner_text('body')
    rep['sessions_panel'] = {
        'open': 'حصص المجموعة' in panel or 'Group sessions' in panel,
        'auto_close_note': '6 ساعات' in panel or '6 hours' in panel,
        'attendance_line': 'آخر تسجيل حضور' in panel or 'Last attendance' in panel or 'لا تسجيلات' in panel,
    }

    # overflow
    rep['h_overflow'] = pg.evaluate("document.documentElement.scrollWidth - document.documentElement.clientWidth")
    rep['errors'] = errs[:3]
    pg.screenshot(path=f'/tmp/p5-{lang}-{width}.png', full_page=False)
    return rep

with sync_playwright() as p:
    b = p.chromium.launch()
    for lang in ['ar', 'en']:
        for w, wh, mob in [('1280', (1280, 900), False), ('390', (390, 844), True)]:
            ctx = b.new_context(viewport={'width': wh[0], 'height': wh[1]}, is_mobile=mob, locale='ar-EG' if lang == 'ar' else 'en-US')
            pg = ctx.new_page()
            try:
                report[f'{lang}-{w}'] = walk(pg, lang, wh[0], wh[1], mob)
            except Exception as e:
                report[f'{lang}-{w}'] = {'walk_error': str(e)[:200]}
            ctx.close()
    # portal + favicon assets check
    ctx = b.new_context(viewport={'width': 390, 'height': 844}, is_mobile=True)
    pg = ctx.new_page()
    pg.goto(f'{BASE}/qr/8oj796jf0rnx26zx8rm4', wait_until='domcontentloaded', timeout=20000)
    time.sleep(3)
    report['portal_renders'] = pg.evaluate("document.body.innerText.length > 20")
    ctx.close()
    b.close()

# asset checks
import urllib.request
for f in ['favicon.ico', 'favicon.svg', 'nokhba-mark.svg', 'apple-touch-icon.png', 'icon-192.png', 'icon-512.png', 'logo-192.png', 'logo-512.png', 'maskable-512.png', 'logo-maskable-512.png', 'favicon-64.png', 'og-image.png']:
    try:
        r = urllib.request.urlopen(f'{BASE}/{f}')
        report.setdefault('assets', {})[f] = r.status == 200 and len(r.read()) > 200
    except Exception:
        report.setdefault('assets', {})[f] = False

print(json.dumps(report, ensure_ascii=False, indent=1))
