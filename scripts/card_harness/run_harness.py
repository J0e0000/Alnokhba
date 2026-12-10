#!/usr/bin/env python3
"""Run the shield-card harness: serve the project root, load the harness
page in headless Chromium, collect window.__RESULTS (incl. QR decode), and
screenshot the rendered cards."""
import asyncio
import json
from playwright.async_api import async_playwright

URL = 'http://127.0.0.1:8123/scripts/card_harness/index.html'
SHOT = '/tmp/render/shield_cards.png'


async def main():
    async with async_playwright() as p:
        browser = await p.chromium.launch()
        page = await browser.new_page(viewport={'width': 1060, 'height': 950})
        errors = []
        page.on('pageerror', lambda e: errors.append(str(e)))
        page.on('console', lambda m: errors.append(f'{m.type}: {m.text}') if ('CHIPS' in m.text or m.type == 'error') else None)
        await page.goto(URL, wait_until='networkidle')
        for _ in range(60):
            st = await page.locator('#status').text_content()
            if st == 'done':
                break
            await page.wait_for_timeout(250)
        res = await page.evaluate('window.__RESULTS || null')
        await page.wait_for_timeout(400)
        await page.screenshot(path=SHOT, full_page=True)
        print(json.dumps({'results': res, 'pageErrors': errors[:6]}, ensure_ascii=False, indent=1))
        await browser.close()


asyncio.run(main())
