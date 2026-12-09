#!/usr/bin/env python3
"""Extract embedded images from the handover docx, in order, then build
contact-sheet montages so all renders can be reviewed in few image reads."""
import zipfile, shutil, os
from PIL import Image

SRC = "/home/z/my-project/upload/Al-Nukhba-Edu-build-prompts-2026-12-09-d80d9d4c.docx"
OUT = "/home/z/my-project/.tmp-docx/imgs"
os.makedirs(OUT, exist_ok=True)

# media files in docx order = document order (word/media/imageN.*)
with zipfile.ZipFile(SRC) as z:
    names = sorted(
        (n for n in z.namelist() if n.startswith("word/media/")),
        key=lambda n: int("".join(c for c in n.rsplit("/", 1)[-1] if c.isdigit()) or 0),
    )
    order = []
    for i, n in enumerate(names, 1):
        ext = n.rsplit(".", 1)[-1]
        path = f"{OUT}/fig{i:02d}.{ext}"
        with z.open(n) as f, open(path, "wb") as o:
            shutil.copyfileobj(f, o)
        order.append(path)

print("extracted", len(order), "images")
for p in order:
    im = Image.open(p)
    print(os.path.basename(p), im.size)

# Montage groups (figs 1-14 admin at ~2 halves, 15-16 before, 17-23 portal after)
def montage(paths, out, cols, target_w=520):
    ims = []
    for p in paths:
        im = Image.open(p).convert("RGB")
        w, h = im.size
        nh = int(h * target_w / w)
        ims.append(im.resize((target_w, nh)))
    rows = (len(ims) + cols - 1) // cols
    col_h = [0] * cols
    # simple grid: equal row height = max
    row_h = max(ims[i].size[1] for i in range(len(ims)))
    W = cols * target_w + (cols + 1) * 8
    H = rows * row_h + (rows + 1) * 8
    sheet = Image.new("RGB", (W, H), (240, 240, 240))
    for i, im in enumerate(ims):
        r, c = divmod(i, cols)
        sheet.paste(im, (8 + c * (target_w + 8), 8 + r * (row_h + 8)))
    sheet.save(out, quality=72)
    print("saved", out, sheet.size)

montage(order[0:7], f"{OUT}/admin_sheet1.jpg", cols=4)   # figs 1-7
montage(order[7:14], f"{OUT}/admin_sheet2.jpg", cols=4)  # figs 8-14
montage(order[14:23], f"{OUT}/portal_sheet.jpg", cols=3) # figs 15-23
