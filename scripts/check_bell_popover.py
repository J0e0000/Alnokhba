"""Bell popover visual check at 390px (demo mode): open app, click bell, screenshot."""
import asyncio
from playwright.async_api import async_playwright

OUT = '/tmp/render'

async def main():
    async with async_playwright() as p:
        browser = await p.chromium.launch()
        ctx = await browser.new_context(
            viewport={'width': 390, 'height': 844},
            user_agent='Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.0 Mobile/15E148 Safari/604.1',
            is_mobile=True, has_touch=True, locale='ar-EG',
        )
        page = await ctx.new_page()
        page.on('pageerror', lambda e: print('PAGEERROR:', e))
        await page.goto('http://localhost:5199/', wait_until='networkidle')
        await page.wait_for_timeout(2500)
        # demo mode: app should render without login
        content = await page.content()
        print('demo?', '__NOKHBA_DEMO__' in content or 'بيئة تجريبية' in content)
        # find the bell button (title="الإشعارات")
        bell = page.locator('button[title="الإشعارات"]')
        cnt = await bell.count()
        print('bell count:', cnt)
        if cnt:
            await bell.first.click()
            await page.wait_for_timeout(700)
            await page.screenshot(path=f'{OUT}/bell-popover-390.png')
            # measure the popover
            box = await page.locator('.glass-card.max-h-80').first.bounding_box()
            print('popover box:', box)
        await browser.close()

asyncio.run(main())
