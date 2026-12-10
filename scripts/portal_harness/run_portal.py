#!/usr/bin/env python3
"""Screenshot the student portal harness (real PortalApp + portal.css) at
desktop and mobile widths, on the الحصص screen — the one the owner reported."""
import asyncio
from playwright.async_api import async_playwright


async def grab(browser, width, height, nav_selector, out):
    page = await browser.new_page(viewport={'width': width, 'height': height})
    errs = []
    page.on('pageerror', lambda e: errs.append(str(e)))
    await page.goto('http://127.0.0.1:8125/scripts/portal_harness/index.html', wait_until='networkidle')
    await page.wait_for_timeout(500)
    await page.locator(nav_selector).first.click()
    await page.wait_for_timeout(500)
    await page.screenshot(path=out, full_page=True)
    print(out, 'errors:', errs[:3])
    await page.close()


async def main():
    async with async_playwright() as p:
        browser = await p.chromium.launch()
        await grab(browser, 1280, 860, '.nk-railitem:has-text("الحصص")', '/tmp/render/portal_desktop.png')
        await grab(browser, 390, 844, '.nk-navitem:has-text("الحصص")', '/tmp/render/portal_mobile.png')
        await browser.close()


asyncio.run(main())
