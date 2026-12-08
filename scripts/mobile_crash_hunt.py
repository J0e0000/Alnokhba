#!/usr/bin/env python3
"""Mobile emulation sweep of the LIVE Alnokhba site — hunt for the
NK-MXEJFNCR-class render crash (ProductionErrorBoundary card on Android/iPhone).
Captures console errors, page errors, and screenshots per page."""
import sys, time, json
from playwright.sync_api import sync_playwright

BASE = 'https://al-nokhbba.vercel.app'
OUT = '/tmp/mobile-hunt'

ANDROID_UA = ('Mozilla/5.0 (Linux; Android 13; SM-G991B) AppleWebKit/537.36 '
              '(KHTML, like Gecko) Chrome/126.0.0.0 Mobile Safari/537.36')
IPHONE_UA = ('Mozilla/5.0 (iPhone; CPU iPhone OS 17_5 like Mac OS X) '
             'AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.5 Mobile/15E148 Safari/604.1')

PAGES = [
    ('landing', '/'),
    ('login', '/?auth=login'),
    ('signup', '/?auth=signup'),
    ('refund', '/refund'),
    ('terms', '/terms'),
    ('privacy', '/privacy'),
]

def sweep(browser, device_name, ua, viewport, dpr, is_mobile, has_touch):
    ctx = browser.new_context(
        user_agent=ua, viewport=viewport, device_scale_factor=dpr,
        is_mobile=is_mobile, has_touch=has_touch, locale='ar-EG',
    )
    errors = []
    page = ctx.new_page()
    page.on('pageerror', lambda e: errors.append(('PAGEERROR', page.url, str(e)[:500])))
    page.on('console', lambda m: errors.append(('CONSOLE_' + m.type, page.url, m.text[:300])) if m.type == 'error' else None)

    results = []
    for name, path in PAGES:
        try:
            page.goto(BASE + path, wait_until='networkidle', timeout=30000)
        except Exception as ex:
            page.goto(BASE + path, wait_until='domcontentloaded', timeout=30000)
        time.sleep(3)  # let lazy chunks + boot watchdog settle
        body = page.evaluate("() => document.body ? document.body.innerText.slice(0,300) : ''")
        crash = 'حدثت مشكلة بسيطة' in body
        stalled = 'جاري التحميل' in body and len(body) < 60
        page.screenshot(path=f'{OUT}/{device_name}-{name}.png')
        results.append({'device': device_name, 'page': name, 'crash': crash, 'stalled': stalled, 'body': body[:160]})
        if crash or stalled:
            # read the persisted diag report (same browser profile) via ?diag=1
            try:
                page.goto(BASE + path.split('?')[0] + '?diag=1', wait_until='domcontentloaded', timeout=20000)
                time.sleep(2)
                diag = page.evaluate("() => document.body.innerText.slice(0, 3000)")
                results.append({'device': device_name, 'page': name + '-DIAG', 'diag': diag})
            except Exception as ex:
                results.append({'device': device_name, 'page': name + '-DIAG', 'err': str(ex)[:200]})
    ctx.close()
    return results, errors

with sync_playwright() as p:
    browser = p.chromium.launch(headless=True)
    all_results, all_errors = [], []
    r, e = sweep(browser, 'android', ANDROID_UA, {'width': 384, 'height': 832}, 3, True, True)
    all_results += r; all_errors += e
    r, e = sweep(browser, 'iphone', IPHONE_UA, {'width': 390, 'height': 844}, 3, True, True)
    all_results += r; all_errors += e
    browser.close()

print(json.dumps({'results': all_results, 'errors': all_errors[:40]}, ensure_ascii=False, indent=1))
