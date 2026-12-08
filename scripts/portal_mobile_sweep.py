#!/usr/bin/env python3
"""Portal /qr/<token> mobile sweep — Android chromium + iPhone webkit (Safari engine).
Real tokens from the test account. Watch for crash card + page errors."""
import time, json
from playwright.sync_api import sync_playwright

BASE = 'https://al-nokhbba.vercel.app'
TOKENS = ['nu8bugnmqwx2rd5w7lz7', 'o6p8iei06htlrpur574n', 'f6x2fbtm5s6ftlcvr6vl']
OUT = '/tmp/mobile-hunt'

ANDROID_UA = ('Mozilla/5.0 (Linux; Android 13; SM-G991B) AppleWebKit/537.36 '
              '(KHTML, like Gecko) Chrome/126.0.0.0 Mobile Safari/537.36')
IPHONE_UA = ('Mozilla/5.0 (iPhone; CPU iPhone OS 17_5 like Mac OS X) '
             'AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.5 Mobile/15E148 Safari/604.1')

def sweep(p, engine_name, engine, ua, w, h):
    logs, results = [], []
    browser = p.__getattribute__(engine).launch(headless=True)
    ctx = browser.new_context(user_agent=ua, viewport={'width': w, 'height': h},
                              device_scale_factor=3, is_mobile=True, has_touch=True, locale='ar-EG')
    page = ctx.new_page()
    page.on('pageerror', lambda e: logs.append(('PAGEERROR', page.url, str(e)[:700])))
    page.on('console', lambda m: logs.append(('CONSOLE_' + m.type, page.url, m.text[:300])) if m.type == 'error' else None)
    for tok in TOKENS:
        try:
            page.goto(f'{BASE}/qr/{tok}', wait_until='networkidle', timeout=40000)
        except Exception:
            pass
        time.sleep(5)
        body = page.evaluate("() => document.body ? document.body.innerText.slice(0,400) : ''")
        crash = 'حدثت مشكلة بسيطة' in body
        results.append({'engine': engine_name, 'token': tok[:8], 'crash': crash, 'body': body[:200]})
        page.screenshot(path=f'{OUT}/portal-{engine_name}-{tok[:8]}.png')
        if crash:
            try:
                page.goto(f'{BASE}/qr/{tok}?diag=1', wait_until='domcontentloaded', timeout=20000)
                time.sleep(3)
                results.append({'engine': engine_name, 'token': tok[:8], 'diag': page.evaluate("() => document.body.innerText.slice(0,3500)")})
            except Exception as ex:
                results.append({'engine': engine_name, 'diag_err': str(ex)[:150]})
            break
    browser.close()
    return results, logs

with sync_playwright() as p:
    all_r, all_l = [], []
    r, l = sweep(p, 'chromium-android', 'chromium', ANDROID_UA, 384, 832)
    all_r += r; all_l += l

print(json.dumps({'results': all_r, 'logs': all_l[:30]}, ensure_ascii=False, indent=1))
