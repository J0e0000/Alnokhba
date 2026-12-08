#!/usr/bin/env python3
"""Post-deploy verification on the LIVE site, mobile emulation:
public pages clean + authenticated home clean + no console errors."""
import time, json
from playwright.sync_api import sync_playwright

BASE = 'https://al-nokhbba.vercel.app'
EMAIL = 'joestudios99@gmail.com'
PASSWORD = 'NkHotfix2026!'
OUT = '/tmp/mobile-hunt'

ANDROID_UA = ('Mozilla/5.0 (Linux; Android 13; SM-G991B) AppleWebKit/537.36 '
              '(KHTML, like Gecko) Chrome/126.0.0.0 Mobile Safari/537.36')

def main():
    logs, results = [], []
    with sync_playwright() as p:
        browser = p.chromium.launch(headless=True)
        ctx = browser.new_context(user_agent=ANDROID_UA, viewport={'width': 384, 'height': 832},
                                  device_scale_factor=3, is_mobile=True, has_touch=True, locale='ar-EG')
        page = ctx.new_page()
        page.on('pageerror', lambda e: logs.append(('PAGEERROR', page.url, str(e)[:600])))
        page.on('console', lambda m: logs.append(('CONSOLE_' + m.type, page.url, m.text[:300])) if m.type == 'error' else None)

        for name, path in [('landing', '/'), ('login', '/?auth=login')]:
            page.goto(BASE + path, wait_until='networkidle', timeout=45000)
            time.sleep(4)
            t = page.evaluate("() => document.body.innerText.slice(0,200)")
            results.append({'page': name, 'crash': 'حدثت مشكلة بسيطة' in t, 'ok': len(t) > 40})
            page.screenshot(path=f'{OUT}/v2-{name}.png')

        # authenticated boot on the new build
        page.goto(BASE + '/?auth=login', wait_until='networkidle', timeout=45000)
        time.sleep(2)
        page.fill('input[type="email"]', EMAIL)
        page.fill('input[type="password"]', PASSWORD)
        page.get_by_role('button', name='دخول').click()
        try: page.wait_for_load_state('networkidle', timeout=30000)
        except Exception: pass
        time.sleep(8)
        t = page.evaluate("() => document.body.innerText.slice(0,300)")
        results.append({'page': 'authed-home', 'crash': 'حدثت مشكلة بسيطة' in t, 'ok': 'مسار الحصص' in t or 'الطلاب' in t or 'حصص اليوم' in t})
        page.screenshot(path=f'{OUT}/v2-authed-home.png')

        # force the deep-retry flag then clean boot → flag must be re-armed (cleared)
        page.evaluate("() => window.sessionStorage.setItem('nk_crash_deep_retry','1')")
        page.goto(BASE + '/', wait_until='networkidle', timeout=45000)
        time.sleep(8)
        flag = page.evaluate("() => window.sessionStorage.getItem('nk_crash_deep_retry')")
        results.append({'page': 'clean-boot-rearm', 'flag_cleared': flag is None})
        page.screenshot(path=f'{OUT}/v2-rearm.png')

        ctx.close(); browser.close()
    print(json.dumps({'results': results, 'logs': logs[:20]}, ensure_ascii=False, indent=1))

if __name__ == '__main__':
    main()
