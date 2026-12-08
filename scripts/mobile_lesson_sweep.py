#!/usr/bin/env python3
"""Open a REAL lesson session (Demo Group A) on mobile emulation, walk its tabs
read-only — the archived strip («المؤرشفون») lives in AttendanceTab and was
never covered. Also test a stateful boot straight into the session."""
import time, json
from playwright.sync_api import sync_playwright

BASE = 'https://al-nokhbba.vercel.app'
EMAIL = 'joestudios99@gmail.com'
PASSWORD = 'NkHotfix2026!'
TID = 'de7fe6e0-e33e-4a53-ab3e-9d349d644a23'
GROUP = 'Demo Group A'
OUT = '/tmp/mobile-hunt'

ANDROID_UA = ('Mozilla/5.0 (Linux; Android 13; SM-G991B) AppleWebKit/537.36 '
              '(KHTML, like Gecko) Chrome/126.0.0.0 Mobile Safari/537.36')

def dismiss(page):
    for label in ('تخطي', 'تمام', 'فهمت', 'يلا نبدأ', 'إغلاق', 'حسنًا'):
        try:
            b = page.get_by_role('button', name=label).first
            if b.is_visible(timeout=400):
                b.click(timeout=800); time.sleep(0.3)
        except Exception:
            pass

def body(page):
    return page.evaluate("() => document.body ? document.body.innerText.slice(0,500) : ''")

def main():
    logs, results = [], []
    with sync_playwright() as p:
        browser = p.chromium.launch(headless=True)
        ctx = browser.new_context(user_agent=ANDROID_UA, viewport={'width': 384, 'height': 832},
                                  device_scale_factor=3, is_mobile=True, has_touch=True, locale='ar-EG')
        page = ctx.new_page()
        page.on('pageerror', lambda e: logs.append(('PAGEERROR', page.url, str(e)[:800])))
        page.on('console', lambda m: logs.append(('CONSOLE_' + m.type, page.url, m.text[:400])) if m.type == 'error' else None)

        # login
        page.goto(BASE + '/?auth=login', wait_until='networkidle', timeout=45000)
        time.sleep(2)
        page.fill('input[type="email"]', EMAIL)
        page.fill('input[type="password"]', PASSWORD)
        page.get_by_role('button', name='دخول').click()
        try: page.wait_for_load_state('networkidle', timeout=30000)
        except Exception: pass
        time.sleep(7)
        dismiss(page)

        # 1) students area → switch status filter to المؤرشفون (478 rows!)
        try:
            page.evaluate("() => { const el = [...document.querySelectorAll('button')].find(b => (b.innerText||'').includes('الطلاب')); if (el) el.click() }")
            time.sleep(4); dismiss(page)
            page.evaluate("() => { const sel = document.querySelector('select'); if (sel) { const opt = [...sel.options].find(o => o.textContent.includes('المؤرشفون')); if (opt) { sel.value = opt.value; sel.dispatchEvent(new Event('change', {bubbles:true})); } } }")
            time.sleep(4)
            results.append({'step': 'archived-tab', 'crash': 'حدثت مشكلة بسيطة' in body(page), 'body': body(page)[:250]})
            page.screenshot(path=f'{OUT}/archived-tab.png')
        except Exception as ex:
            results.append({'step': 'archived-tab', 'err': str(ex)[:200]})

        # 2) home → open the real lesson card (not exam) — click the first card of مسار الحصص section
        page.evaluate("() => { const el = [...document.querySelectorAll('button')].find(b => (b.innerText||'').includes('الرئيسية')); if (el) el.click() }")
        time.sleep(4); dismiss(page)
        # find cards containing the group name, excluding امتحان
        try:
            clicked = page.evaluate("""() => {
              const cards = [...document.querySelectorAll('.nk-session-card, [class*=session] button, button')];
              const c = cards.find(b => (b.innerText||'').includes('%s') && !(b.innerText||'').includes('امتحان'));
              if (c) { c.click(); return c.innerText.slice(0,80) }
              return null
            }""" % GROUP)
            results.append({'step': 'lesson-card-click', 'clicked': clicked})
        except Exception as ex:
            results.append({'step': 'lesson-card-click', 'err': str(ex)[:150]})
        time.sleep(6); dismiss(page)
        results.append({'step': 'lesson-open', 'crash': 'حدثت مشكلة بسيطة' in body(page), 'body': body(page)[:300]})
        page.screenshot(path=f'{OUT}/lesson-open.png')

        # 3) walk session tabs read-only (الحضور هو الافتراضي — الشريط المؤرشف)
        for tab in ('الحضور', 'المتابعة', 'المراجعة', 'الامتحانات', 'التقرير'):
            try:
                t = page.locator(f'button:has-text("{tab}")').first
                if t.is_visible(timeout=1500):
                    t.click(timeout=2500)
                    time.sleep(4)
                    results.append({'step': 'tab-' + tab, 'crash': 'حدثت مشكلة بسيطة' in body(page), 'body': body(page)[:180]})
                    page.screenshot(path=f'{OUT}/lesson-tab-{tab}.png')
            except Exception:
                pass

        # 4) stateful boot: seed nav state → reload → boots straight into session
        try:
            page.evaluate("""(tid) => {
              localStorage.setItem('nokhba_nav_state_' + tid, JSON.stringify({ area:'session', sessionParams:{ groupId:'%s' }, savedAt: new Date().toISOString() }))
            }""" % GROUP, TID)
            page.goto(BASE + '/', wait_until='networkidle', timeout=45000)
            time.sleep(9); dismiss(page)
            results.append({'step': 'stateful-boot', 'crash': 'حدثت مشكلة بسيطة' in body(page), 'body': body(page)[:300]})
            page.screenshot(path=f'{OUT}/stateful-boot.png')
        except Exception as ex:
            results.append({'step': 'stateful-boot', 'err': str(ex)[:200]})

        ctx.close(); browser.close()
    print(json.dumps({'results': results, 'logs': logs[:30]}, ensure_ascii=False, indent=1))

if __name__ == '__main__':
    main()
