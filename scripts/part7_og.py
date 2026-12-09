#!/usr/bin/env python3
"""Part 7 og-image — browser render so the wordmark uses the REAL Cairo webfont
(same as the site), not an upscaled crop. 1200×630 navy card: cream tile with
the new primary mark + «النخبة» wordmark + gold rule + locator line."""
from playwright.sync_api import sync_playwright

HTML = """<!doctype html><html lang="ar" dir="rtl"><head><meta charset="utf-8">
<link rel="preconnect" href="https://fonts.googleapis.com">
<link rel="preconnect" href="https://fonts.gstatic.com" crossorigin>
<link href="https://fonts.googleapis.com/css2?family=Cairo:wght@700;900&display=swap" rel="stylesheet">
<style>
  html,body{margin:0;padding:0}
  .card{width:1200px;height:630px;box-sizing:border-box;display:flex;align-items:center;gap:70px;
    padding:0 90px;background:linear-gradient(160deg,#0B1F3A 0%,#12294D 55%,#16305A 100%);
    font-family:'Cairo',sans-serif}
  .tile{width:330px;height:330px;border-radius:74px;background:#F6F1E4;display:grid;place-items:center;
    flex:none;box-shadow:0 30px 60px rgba(2,6,16,.45)}
  .txt{display:flex;flex-direction:column;gap:18px}
  .word{font-size:150px;font-weight:900;color:#F6F1E4;line-height:1;letter-spacing:-.01em}
  .rule{width:300px;height:7px;background:#C9A24B;border-radius:4px}
  .sub{font-size:34px;font-weight:700;color:rgba(246,241,228,.72);line-height:1.3}
</style></head><body><div class="card">
  <div class="tile"><svg width="222" height="222" viewBox="0 0 200 200">
    <path d="M0 99 A100 100 0 0 0 200 99 L144 99 A44 44 0 0 1 56 99 Z" fill="#0B1F3A"/>
    <path d="M100 1 L142.5 43.5 L100 86 L57.5 43.5 Z" fill="#C9A24B"/></svg></div>
  <div class="txt">
    <div class="word">النخبة</div>
    <div class="rule"></div>
    <div class="sub">منصة إدارة النخبة التعليمية</div>
  </div>
</div></body></html>"""

with sync_playwright() as p:
    b = p.chromium.launch()
    pg = b.new_page(viewport={'width': 1200, 'height': 630})
    pg.set_content(HTML, wait_until='networkidle')
    pg.evaluate("document.fonts.ready")
    pg.wait_for_timeout(1200)
    pg.screenshot(path='/home/z/my-project/frontend/public/og-image.png')
    b.close()
from PIL import Image
import os
p = '/home/z/my-project/frontend/public/og-image.png'
print('og-image', Image.open(p).size, os.path.getsize(p), 'bytes')
