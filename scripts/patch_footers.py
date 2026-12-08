#!/usr/bin/env python3
"""Post-process footers: map each section's footerReference to its footer XML
via document.xml + rels, patch PAGE instrText with \\* ROMAN (front matter) or
\\* arabic (body); strip empty <w:pgNumType/> from document.xml."""
import re, shutil, sys, zipfile, os

path = sys.argv[1]
tmp = path + ".tmp"

with zipfile.ZipFile(path) as z:
    names = z.namelist()
    files = {n: z.read(n) for n in names}

doc = files["word/document.xml"].decode("utf-8")
rels = files["word/_rels/document.xml.rels"].decode("utf-8")

# 1. strip empty pgNumType (cover section artifact)
doc_patched = doc.replace("<w:pgNumType/>", "")

# 2. find default footerReferences in section order
ref_ids = re.findall(r'<w:footerReference w:type="default" r:id="(rId\d+)"/>', doc_patched)
rel_map = dict(re.findall(r'Id="(rId\d+)"[^>]*Target="(footer\d+\.xml)"', rels))
ordered_footers = [rel_map[r] for r in ref_ids if r in rel_map]
print("footer order (front-matter first):", ordered_footers)

def patch_footer(xml: str, fmt: str) -> str:
    # bare PAGE instrText -> explicit format switch
    return re.sub(
        r'(<w:instrText[^>]*>)\s*PAGE\s*(</w:instrText>)',
        lambda m: m.group(1) + f' PAGE \\* {fmt} \\* MERGEFORMAT ' + m.group(2),
        xml)

for i, fname in enumerate(ordered_footers):
    key = "word/" + fname
    if key in files:
        fmt = "ROMAN" if i == 0 else "arabic"
        files[key] = patch_footer(files[key].decode("utf-8"), fmt).encode("utf-8")
        print(f"patched {fname} -> {fmt}")

files["word/document.xml"] = doc_patched.encode("utf-8")

with zipfile.ZipFile(tmp, "w", zipfile.ZIP_DEFLATED) as z:
    for n in names:
        z.writestr(n, files[n])
shutil.move(tmp, path)
print("OK")
