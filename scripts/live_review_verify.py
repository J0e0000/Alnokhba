"""Post-deploy live verification for the live-review round (A1-A7, B8-B10, C12-C17).
Sweeps landing/login anonymously + a logged-in pass with the temp test password.
NEVER restores or touches credentials here — the caller does the restore."""
import asyncio, re, sys
from playwright.async_api import async_playwright

BASE = 'https://al-nokhbba.vercel.app'
EMAIL = 'joestudios99@gmail.com'
PASSWORD = 'NokhbaTest2026!x'

IPH = dict(user_agent='Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.0 Mobile/15E148 Safari/604.1', viewport={'width': 390, 'height': 844}, is_mobile=True, has_touch=True)
AND = dict(user_agent='Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/158.0.0.0 Mobile Safari/537.36', viewport={'width': 412, 'height': 915}, is_mobile=True, has_touch=True)

async def anon_sweep(ctx, label, results):
    page = await ctx.new_page()
    errs = []
    page.on('pageerror', lambda e: errs.append(str(e)))
    console_errs = []
    page.on('console', lambda m: console_errs.append(m.text) if m.type == 'error' else None)
    await page.goto(BASE + '/', wait_until='networkidle')
    await page.wait_for_timeout(2500)
    body = await page.inner_text('body')
    results[f'{label}:/landing'] = 'Edu landing' if 'مسار واحد' in body else 'UNKNOWN'
    results[f'{label}:/landing-trial7'] = 'trial 7 ✓' if re.search(r'7 أيام|٧ أيام', body) else 'NO trial-7 text'
    results[f'{label}:/landing-errors'] = errs[:2] or 'clean'
    # login page
    await page.goto(BASE + '/?auth=login', wait_until='networkidle')
    await page.wait_for_timeout(2000)
    body2 = await page.inner_text('body')
    results[f'{label}:login'] = 'login form' if 'كلمة المرور' in body2 else 'UNKNOWN'
    results[f'{label}:login-errors'] = errs[:2] or 'clean'
    await page.close()

async def auth_pass(ctx, label, results):
    page = await ctx.new_page()
    errs = []
    page.on('pageerror', lambda e: errs.append(str(e)))
    try:
        await page.goto(BASE + '/?auth=login', wait_until='networkidle')
        await page.wait_for_timeout(2000)
        await page.fill('input[type="email"]', EMAIL)
        await page.fill('input[type="password"]', PASSWORD)
        await page.click('button[type="submit"]')
        await page.wait_for_timeout(9000)
        body = await page.inner_text('body')
        results[f'{label}:home-state'] = 'قادمة ✓' if 'قادمة' in body else ('جارية الآن!' if 'جارية الآن' in body else 'no session text')
        # nudge banner
        results[f'{label}:nudge'] = 'shown ✓' if 'جربت تبعت إشعار' in body or 'جربت' in body else 'not shown'
        # broadcast popup
        results[f'{label}:broadcast-popup'] = 'shown ✓' if 'رسالة من إدارة النخبة' in body else 'not shown (maybe dismissed/absent)'
        # header toggles on phone
        lang_visible = await page.locator('button[title="العربية / English"]').first.is_visible()
        theme_visible = await page.locator('button[aria-label*="Switch to"]').first.is_visible()
        results[f'{label}:header-en-moon'] = f'EN={lang_visible} moon={theme_visible}'
        # calls page
        nav = page.locator('nav.nk-bottom-nav button', has_text='الاتصالات')
        if await nav.count():
            await nav.first.click()
            await page.wait_for_timeout(4000)
            body2 = await page.inner_text('body')
            m = re.search(r'إجراءات معلقة \((\d+)\)', body2)
            results[f'{label}:calls-pending'] = f'count={m.group(1)}' if m else 'SECTION MISSING'
        else:
            results[f'{label}:calls-pending'] = 'nav not reachable'
        results[f'{label}:errors'] = errs[:2] or 'clean'
    except Exception as e:
        results[f'{label}:EXCEPTION'] = str(e)[:200]
    finally:
        await page.close()

async def main():
    results = {}
    async with async_playwright() as p:
        browser = await p.chromium.launch()
        for label, prof in [('iphone', IPH), ('android', AND)]:
            ctx = await browser.new_context(locale='ar-EG', timezone_id='Africa/Cairo', **prof)
            await anon_sweep(ctx, label, results)
            await auth_pass(ctx, label, results)
            await ctx.close()
        await browser.close()
    for k, v in results.items():
        print(f'{k}: {v}')

asyncio.run(main())
