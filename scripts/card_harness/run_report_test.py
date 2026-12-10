#!/usr/bin/env python3
"""Run the student-report PDF harness in headless Chromium, save the produced
PDF, and rasterize its pages for visual inspection."""
import asyncio
import base64
from playwright.async_api import async_playwright

PDF = '/tmp/render/report_test.pdf'


async def main():
    async with async_playwright() as p:
        browser = await p.chromium.launch()
        page = await browser.new_page(viewport={'width': 1280, 'height': 900})
        errs = []
        page.on('pageerror', lambda e: errs.append(str(e)))
        await page.goto('http://127.0.0.1:8123/scripts/report_pdf_test.html', wait_until='networkidle')
        out = await page.evaluate(
            "window.runTest().then((r) => 'OK pages=' + r.pages).catch((e) => 'FAIL ' + String(e && e.message || e))"
        )
        b64 = await page.evaluate('window.__pdfB64 || null')
        if b64:
            open(PDF, 'wb').write(base64.b64decode(b64))
        print(out, '| pageErrors:', errs[:3])
        await browser.close()


asyncio.run(main())
