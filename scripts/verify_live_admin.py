#!/usr/bin/env python3
"""Verify the live deploy passes the Vercel checkpoint (curl gets challenged):
load the site in headless Chromium, then same-origin fetch the entry chunk to
find the live AdminDashboard chunk and confirm the deletion UI shipped."""
import asyncio
from playwright.async_api import async_playwright

MARKERS = ['حذف نهائي', 'admin_delete_teacher', 'migration_069_admin_delete_teacher', 'حذف الحساب نهائيًا']


async def main():
    async with async_playwright() as p:
        browser = await p.chromium.launch()
        page = await browser.new_page()
        await page.goto('https://al-nokhbba.vercel.app/', wait_until='networkidle')
        await page.wait_for_timeout(1500)

        entry = await page.evaluate("""async () => {
            const link = document.querySelector('script[type="module"][src*="/app-v2/"]')
            return link ? new URL(link.src).pathname : null
        }""")
        print('entry chunk:', entry)

        admin_chunk = await page.evaluate("""async (entry) => {
            const txt = await fetch(entry).then(r => r.text())
            const m = txt.match(/AdminDashboard-[A-Za-z0-9_-]*\\.js/)
            return m ? m[0] : null
        }""", entry)
        print('admin chunk:', admin_chunk)

        if admin_chunk:
            hits = await page.evaluate("""async ([chunk, markers]) => {
                const txt = await fetch('/app-v2/' + chunk).then(r => r.text())
                return markers.map(m => [m, txt.includes(m)])
            }""", [admin_chunk, MARKERS])
            for m, ok in hits:
                print(('OK  ' if ok else 'MISS'), m)
        await browser.close()


asyncio.run(main())
