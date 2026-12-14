#!/usr/bin/env python3
"""Verify the any-date-session feature on the live deploy (Vercel checkpoints
plain curl, so use headless Chromium): collect every app-v2 chunk referenced
from the entry chunk (2 levels) and search for the feature markers."""
import asyncio
from playwright.async_api import async_playwright

MARKERS = {
    'فتح حصة لهذا اليوم ←': 'HomePage day cards always openable',
    'مش حصة النهارده': 'SessionWorkspace off-day notice',
    'اتفتحت حصة جديدة بتاريخ': 'Store: create session for any date',
    'فتح حصة ←': 'SessionsListArea weekly rows clickable',
    'أي حصة في أي وقت': 'owner-rule comments shipped',
}


async def main():
    async with async_playwright() as p:
        browser = await p.chromium.launch()
        page = await browser.new_page()
        await page.goto('https://al-nokhbba.vercel.app/', wait_until='networkidle')
        await page.wait_for_timeout(1500)

        all_txt = await page.evaluate("""async () => {
            const seen = new Set()
            const queue = []
            const entry = document.querySelector('script[type="module"][src*="/app-v2/"]')
            if (entry) queue.push(new URL(entry.src).pathname)
            document.querySelectorAll('link[rel="modulepreload"][href*="/app-v2/"]').forEach((l) => queue.push(new URL(l.href).pathname))
            const texts = []
            let depth = 0
            while (queue.length && depth < 3) {
                const batch = queue.splice(0, queue.length)
                for (const path of batch) {
                    if (seen.has(path)) continue
                    seen.add(path)
                    const txt = await fetch(path).then(r => r.text())
                    texts.push(txt)
                    for (const m of txt.matchAll(/[\\w./-]*app-v2\\/[\\w-]+-[\\w-]+\\.js/g)) {
                        const p2 = m[0].startsWith('/') ? m[0] : '/' + m[0]
                        if (!seen.has(p2)) queue.push(p2)
                    }
                }
                depth++
            }
            return texts.join('\\n')
        }""")
        print(f'fetched {all_txt.count(chr(10)) + 1} chunk contents, {len(all_txt)} chars')
        ok_all = True
        for marker, label in MARKERS.items():
            ok = marker in all_txt
            ok_all = ok_all and ok
            print(('OK  ' if ok else 'MISS'), label, '—', marker)
        print('LIVE CHECK:', 'PASS' if ok_all else 'FAIL')
        await browser.close()


asyncio.run(main())
