#!/usr/bin/env python3
"""Tap the restored send-queue resume chip on the LIVE site (mobile emulation)
and watch for the crash. Read-only: opens the queue modal, does NOT send."""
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
        page.on('pageerror', lambda e: logs.append(('PAGEERROR', page.url, str(e)[:800])))
        page.on('console', lambda m: logs.append(('CONSOLE_' + m.type, page.url, m.text[:400])) if m.type == 'error' else None)

        page.goto(BASE + '/?auth=login', wait_until='networkidle', timeout=45000)
        time.sleep(2)
        page.fill('input[type="email"]', EMAIL)
        page.fill('input[type="password"]', PASSWORD)
        page.get_by_role('button', name='دخول').click()
        try:
            page.wait_for_load_state('networkidle', timeout=30000)
        except Exception:
            pass
        time.sleep(7)
        for label in ('تخطي', 'تمام', 'فهمت', 'يلا نبدأ', 'إغلاق'):
            try:
                b = page.get_by_role('button', name=label).first
                if b.is_visible(timeout=400):
                    b.click(timeout=800)
                    time.sleep(0.4)
            except Exception:
                pass

        # find the resume chip
        chip = page.locator('button:has-text("استكمال قائمة الإرسال")').first
        if not chip.is_visible(timeout=6000):
            chip = page.locator('text=استكمال قائمة الإرسال').first
        results.append({'step': 'chip-found', 'visible': chip.is_visible() if chip else False})
        chip.click(timeout=5000)
        time.sleep(5)
        body = page.evaluate("() => document.body.innerText.slice(0, 600)")
        crash = 'حدثت مشكلة بسيطة' in body
        results.append({'step': 'queue-open', 'crash': crash, 'body': body})
        page.screenshot(path=f'{OUT}/queue-open.png')

        if crash:
            # read the diag report persisted by the engine (same context)
            page.goto(BASE + '/?diag=1', wait_until='domcontentloaded', timeout=20000)
            time.sleep(3)
            diag = page.evaluate("() => document.body.innerText.slice(0, 4000)")
            results.append({'step': 'diag', 'diag': diag})
            page.screenshot(path=f'{OUT}/queue-crash-diag.png')
        else:
            # also try closing it safely
            try:
                page.locator('button:has-text("إيقاف"), button:has-text("إغلاق"), button:has-text("✕")').first.click(timeout=2000)
                time.sleep(2)
                results.append({'step': 'queue-closed', 'crash': 'حدثت مشكلة بسيطة' in page.evaluate("() => document.body.innerText.slice(0,300)")})
            except Exception as ex:
                results.append({'step': 'queue-closed', 'err': str(ex)[:150]})

        ctx.close()
        browser.close()
    print(json.dumps({'results': results, 'logs': logs[:30]}, ensure_ascii=False, indent=1))

if __name__ == '__main__':
    main()
