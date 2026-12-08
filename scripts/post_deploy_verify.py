#!/usr/bin/env python3
"""Final live verification after the TDZ hot fix deploy.
Android + iPhone emulation across key public pages; zero console/page errors
and no ProductionErrorBoundary card anywhere. Also reports the diag harness's
own crash counter when the ?diag=1 page exposes one."""
import json, sys, time
from playwright.sync_api import sync_playwright

BASE = 'https://al-nokhbba.vercel.app'
ANDROID_UA = ('Mozilla/5.0 (Linux; Android 10; K) AppleWebKit/537.36 '
              '(KHTML, like Gecko) Chrome/158.0.0.0 Mobile Safari/537.36')
IPHONE_UA = ('Mozilla/5.0 (iPhone; CPU iPhone OS 17_5 like Mac OS X) '
             'AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.5 Mobile/15E148 Safari/604.1')
CRASH_MARKERS = ('حدث خطأ', 'something went wrong', 'ProductionErrorBoundary')
PAGES = [('landing', '/'), ('login', '/?auth=login'), ('diag', '/?diag=1')]

def sweep(b, label, ua, width, height, is_mobile):
    ctx = b.new_context(user_agent=ua, viewport={'width': width, 'height': height},
                        is_mobile=is_mobile, has_touch=True, locale='ar-EG')
    out = {}
    for name, path in PAGES:
        pg = ctx.new_page()
        errs = []
        pg.on('pageerror', lambda e: errs.append('pageerror: ' + str(e)[:200]))
        pg.on('console', lambda m: errs.append(f'console.{m.type}: {m.text[:200]}') if m.type == 'error' else None)
        try:
            pg.goto(BASE + path, wait_until='domcontentloaded', timeout=45000)
            pg.wait_for_timeout(7000)
            body = ''
            try:
                body = pg.evaluate('document.body ? document.body.innerText.slice(0,4000) : ""')
            except Exception:
                pass
            crash_card = any(m.lower() in body.lower() for m in CRASH_MARKERS)
            diag = None
            for key in ('window.__nkDiag', 'window.__diagResult', 'window.__nokhbaDiag'):
                try:
                    v = pg.evaluate(key)
                    if v:
                        diag = v
                        break
                except Exception:
                    pass
            out[f'{label}/{name}'] = {
                'errors': errs[:8],
                'crash_card': crash_card,
                'body_head': body[:120].replace('\n', ' | '),
                'diag': diag,
            }
        except Exception as e:
            out[f'{label}/{name}'] = {'fatal': str(e)[:300]}
        finally:
            pg.close()
    ctx.close()
    return out

with sync_playwright() as p:
    b = p.chromium.launch()
    results = {}
    results.update(sweep(b, 'android', ANDROID_UA, 390, 844, True))
    results.update(sweep(b, 'iphone', IPHONE_UA, 390, 844, True))
    b.close()

clean = True
for k, v in results.items():
    errs = v.get('errors') or ([v['fatal']] if v.get('fatal') else [])
    bad = v.get('crash_card') or errs
    if bad:
        clean = False
    print(f"{k}: {'OK ✅' if not bad else 'PROBLEM ❌'} | crash_card={v.get('crash_card')} | errors={len(errs)}")
    for e in errs[:4]:
        print('   ', e)
    if v.get('diag'):
        print('    diag:', json.dumps(v['diag'], ensure_ascii=False)[:300])
print('OVERALL:', 'PASS ✅ — no crashes on mobile emulation' if clean else 'FAIL ❌')
sys.exit(0 if clean else 1)
