#!/usr/bin/env python3
"""Screenshot the QR-card redesign showcase for visual verification."""
import asyncio
from playwright.async_api import async_playwright

OUT = '/tmp/render'
URL = 'file:///home/z/my-project/download/qr-card-redesigns.html'

async def main():
    async with async_playwright() as p:
        browser = await p.chromium.launch()
        page = await browser.new_page(viewport={'width': 1180, 'height': 900}, device_scale_factor=1)
        await page.goto(URL, wait_until='networkidle')
        await page.wait_for_timeout(1200)
        await page.screenshot(path=f'{OUT}/qr_show_full.png', full_page=True)
        # One viewport shot of variant 1 for close inspection
        await page.locator('#v1').scroll_into_view_if_needed()
        await page.wait_for_timeout(300)
        await page.screenshot(path=f'{OUT}/qr_show_v1.png')
        # Check all 6 variants rendered and QRs present
        variants = await page.locator('.variant').count()
        qrs = await page.locator('.qrbox svg').count()
        title = await page.title()
        print(f'variants={variants} qr_svgs={qrs} title={title}')
        await browser.close()

asyncio.run(main())
