#!/usr/bin/env python3
"""Reproduce the MessageQueueModal TDZ crash (both code paths) on a dev build.
Pass criteria after the hot fix: zero page errors, both roots render ملخص الإرسال."""
import json, time, sys
from playwright.sync_api import sync_playwright

ANDROID_UA = ('Mozilla/5.0 (Linux; Android 10; K) AppleWebKit/537.36 '
              '(KHTML, like Gecko) Chrome/158.0.0.0 Mobile Safari/537.36')
URL = 'http://localhost:5199/repro.html'

with sync_playwright() as p:
    b = p.chromium.launch()
    ctx = b.new_context(user_agent=ANDROID_UA, viewport={'width': 390, 'height': 844},
                        is_mobile=True, has_touch=True, locale='ar-EG')
    pg = ctx.new_page()
    errors = []
    pg.on('pageerror', lambda e: errors.append('pageerror: ' + str(e)))
    pg.on('console', lambda m: errors.append(f'console.{m.type}: {m.text}') if m.type == 'error' else None)
    pg.goto(URL, wait_until='domcontentloaded', timeout=30000)
    res = None
    for _ in range(30):
        try:
            res = pg.evaluate('window.__result')
            if res:
                break
        except Exception:
            pass
        time.sleep(0.5)
    print('RESULT:', json.dumps(res, ensure_ascii=False) if res else 'NO RESULT (timeout)')
    uniq = [e for e in errors if 'before initialization' in e or 'pageerror' in e]
    print('RELEVANT ERRORS:', json.dumps(uniq[:6], ensure_ascii=False))
    ok = bool(res) and not res['crashes'] and res['aHasSummary'] and res['bHasSummary']
    print('VERDICT:', 'PASS ✅' if ok else 'FAIL ❌')
    b.close()
    sys.exit(0 if ok else 1)
