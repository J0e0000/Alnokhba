#!/usr/bin/env python3
"""Run the report-PDF browser harness, save the generated PDF, and note page count."""
import asyncio
import base64
from playwright.async_api import async_playwright

PDF_OUT = '/tmp/render/report_test.pdf'
BASE = 'http://127.0.0.1:8791/scripts/report_pdf_test.html'

async def main():
    async with async_playwright() as p:
        browser = await p.chromium.launch(args=['--allow-file-access-from-files'])
        page = await browser.new_page(viewport={'width': 1280, 'height': 900})
        errors = []
        page.on('pageerror', lambda e: errors.append(str(e)))
        page.on('console', lambda m: errors.append(m.text) if m.type == 'error' else None)
        await page.goto(BASE, wait_until='networkidle')
        await page.wait_for_timeout(1500)  # let Cairo font settle
        try:
            res = await page.evaluate('window.runTest()')
        except Exception as e:
            print('EVAL FAILED:', str(e).splitlines()[0])
            res = None
        print('console errors:', errors[:8] if errors else 'none')
        if not res:
            raise SystemExit(1)
        pdf_b64 = res['b64']
        with open(PDF_OUT, 'wb') as f:
            f.write(base64.b64decode(pdf_b64))
        print('pages:', res.get('pages'), 'errors:', errors[:5] if errors else 'none')
        await browser.close()

asyncio.run(main())
