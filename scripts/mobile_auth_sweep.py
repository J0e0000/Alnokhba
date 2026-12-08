#!/usr/bin/env python3
"""Authenticated mobile sweep of the LIVE site as the big test account.
READ-ONLY: opens screens, never completes a session, never sends anything.
Captures page errors, console errors, crash card, and persists diag report."""
import sys, time, json
from playwright.sync_api import sync_playwright

BASE = 'https://al-nokhbba.vercel.app'
EMAIL = 'joestudios99@gmail.com'
PASSWORD = 'NkHotfix2026!'
OUT = '/tmp/mobile-hunt'

ANDROID_UA = ('Mozilla/5.0 (Linux; Android 13; SM-G991B) AppleWebKit/537.36 '
              '(KHTML, like Gecko) Chrome/126.0.0.0 Mobile Safari/537.36')

def dismiss_overlays(page):
    """Dismiss tour / welcome popups if present (they block the UI otherwise)."""
    for label in ('تخطي', 'تخطى', 'إنهاء الجولة', 'يلا نبدأ', 'تمام', 'فهمت', 'إغلاق', 'لاحقًا'):
        try:
            b = page.get_by_role('button', name=label).first
            if b.is_visible(timeout=400):
                b.click(timeout=800)
                time.sleep(0.4)
        except Exception:
            pass

def body_text(page):
    try:
        return page.evaluate("() => document.body ? document.body.innerText.slice(0,400) : ''")
    except Exception:
        return '<eval failed>'

def is_crash(page):
    t = body_text(page)
    return 'حدثت مشكلة بسيطة' in t

def main():
    logs = []
    results = []
    with sync_playwright() as p:
        browser = p.chromium.launch(headless=True)
        ctx = browser.new_context(
            user_agent=ANDROID_UA, viewport={'width': 384, 'height': 832},
            device_scale_factor=3, is_mobile=True, has_touch=True, locale='ar-EG',
        )
        page = ctx.new_page()
        page.on('pageerror', lambda e: logs.append(('PAGEERROR', page.url, str(e)[:600])))
        page.on('console', lambda m: logs.append(('CONSOLE_' + m.type, page.url, m.text[:300])) if m.type == 'error' else None)

        # 1) login
        page.goto(BASE + '/?auth=login', wait_until='networkidle', timeout=45000)
        time.sleep(2)
        page.fill('input[type="email"]', EMAIL)
        page.fill('input[type="password"]', PASSWORD)
        page.get_by_role('button', name='دخول').click()
        try:
            page.wait_for_load_state('networkidle', timeout=30000)
        except Exception:
            pass
        time.sleep(6)
        dismiss_overlays(page)
        time.sleep(1)
        results.append({'step': 'home', 'crash': is_crash(page), 'body': body_text(page)})
        page.screenshot(path=f'{OUT}/app-home.png')

        if is_crash(page):
            print(json.dumps({'results': results, 'logs': logs}, ensure_ascii=False, indent=1))
            return

        # 2) walk the main areas via bottom/side nav buttons
        areas = [('الطلاب', 'students'), ('السجل', 'history'), ('التقارير', 'reports'),
                 ('الواجبات', 'homework'), ('الرئيسية', 'home')]
        for label, key in areas:
            try:
                btn = page.get_by_role('button', name=label, exact=False).first
                if not btn.is_visible(timeout=1500):
                    raise Exception('not visible')
                btn.click(timeout=3000)
            except Exception as ex:
                try:
                    page.evaluate(f"() => {{ const el = [...document.querySelectorAll('button')].find(b => b.innerText.includes('{label}')); if (el) el.click() }}")
                except Exception:
                    pass
            time.sleep(4)
            dismiss_overlays(page)
            time.sleep(1)
            results.append({'step': key, 'crash': is_crash(page), 'body': body_text(page)[:220]})
            page.screenshot(path=f'{OUT}/app-{key}.png')
            if is_crash(page):
                print(json.dumps({'results': results, 'logs': logs}, ensure_ascii=False, indent=1))
                return

        # 3) open the FIRST session card (read-only inside)
        try:
            card = page.locator('.nk-session-card').first
            if card.is_visible(timeout=4000):
                card.click(timeout=3000)
                time.sleep(5)
                dismiss_overlays(page)
                results.append({'step': 'session-open', 'crash': is_crash(page), 'body': body_text(page)[:220]})
                page.screenshot(path=f'{OUT}/app-session.png')
        except Exception as ex:
            results.append({'step': 'session-open', 'err': str(ex)[:150]})

        if is_crash(page):
            pass  # fall through to diag read
        else:
            # 4) session tabs — read-only
            for tab in ('المتابعة', 'الواجب', 'الامتحانات', 'التقرير', 'المراجعة'):
                try:
                    t = page.locator(f'button:has-text("{tab}")').first
                    if t.is_visible(timeout=1200):
                        t.click(timeout=2000)
                        time.sleep(3)
                        results.append({'step': 'tab-' + tab, 'crash': is_crash(page)})
                        page.screenshot(path=f'{OUT}/app-tab-{tab}.png')
                        if is_crash(page):
                            break
                except Exception:
                    pass

        ctx.close()
        browser.close()

    print(json.dumps({'results': results, 'logs': logs[:30]}, ensure_ascii=False, indent=1))

if __name__ == '__main__':
    main()
