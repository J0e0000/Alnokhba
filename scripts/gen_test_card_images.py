#!/usr/bin/env python3
"""Generate numbered test card JPEGs (fronts F1..F16, backs B1..B16) for the
composeCardsPdf page-order verification."""
import os
from PIL import Image, ImageDraw, ImageFont

OUT = '/tmp/card_imgs'
os.makedirs(OUT, exist_ok=True)

try:
    font = ImageFont.truetype('/usr/share/fonts/truetype/dejavu/DejaVuSans-Bold.ttf', 120)
except Exception:
    font = ImageFont.load_default()

W, H = 1027, 648
for i in range(1, 17):
    for kind, bg, fg in (('f', '#0B1F3A', '#C9A24B'), ('b', '#F6F1E4', '#0B1F3A')):
        img = Image.new('RGB', (W, H), bg)
        d = ImageDraw.Draw(img)
        text = f'{kind.upper()}{i}'
        bbox = d.textbbox((0, 0), text, font=font)
        tw, th = bbox[2] - bbox[0], bbox[3] - bbox[1]
        d.text(((W - tw) / 2, (H - th) / 2), text, fill=fg, font=font)
        img.save(f'{OUT}/{kind}{i}.jpg', quality=90)
print('images ready:', len(os.listdir(OUT)))
