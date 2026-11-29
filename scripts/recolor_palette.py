#!/usr/bin/env python3
"""Recolor Alnokhba to the LOGO A palette (navy #0B1F3A, gold #C9A24B, cream #F6F1E4).
- Exact token edits for the light/dark blocks in index.css
- Case-insensitive hex + orange-rgba sweep across index.css and all JSX
Every mapping is contrast-checked (see scripts/palette_calc.py output)."""
import re, glob, os

ROOT = '/home/z/my-project/frontend'
CSS = f'{ROOT}/src/index.css'

# (old, new) — hex sweep, case-insensitive
HEX_MAP = [
    # old orange brand → new gold ramp
    ('#FB9C1B', '#C9A24B'), ('#E07F00', '#977529'), ('#B86800', '#86651E'),
    ('#945000', '#6E5218'), ('#F38800', '#B38F3C'), ('#FFBD4E', '#D3B36B'),
    ('#FBBF6D', '#D3B36B'), ('#FDD49A', '#E2CD9F'), ('#FFE9C7', '#F1E6C8'),
    ('#FFF6E8', '#FAF7F0'), ('#D4AF37', '#C9A24B'),
    ('#F3D7A8', '#E6D3A4'), ('#EEC98F', '#DEC98F'), ('#E2B878', '#D3B36B'),
    ('#D9B57C', '#C9B27E'), ('#D99A5B', '#B38F3C'), ('#43301A', '#1D1503'),
    ('#1D0E03', '#1D1503'),
    # old navy → kit navy
    ('#142D62', '#0B1F3A'), ('#24418C', '#1D3460'), ('#0D1C3D', '#0B1F3A'),
    ('#13224D', '#0B1F3A'), ('#1D3168', '#16305A'), ('#0D1730', '#0A1526'),
    ('#16234E', '#12213C'), ('#223055', '#16305A'), ('#0A1122', '#0A1526'),
    ('#101A30', '#0F1E38'), ('#475E8C', '#2C4A73'), ('#22336B', '#24406E'),
    # old light-theme text/surface hexes that fight cream
    ('#A65700', '#86651E'), ('#8C4900', '#6E5218'), ('#DD7E06', '#977529'),
    ('#FFF4E5', '#F6F1E4'), ('#F5F8FC', '#F6F1E4'), ('#1A2338', '#0B1F3A'),
    ('#47536E', '#3E4A63'), ('#5D6B87', '#586276'),
    # leftover hues → navy-blue family
    ('#0E7F74', '#2B5382'), ('#4FD1C5', '#7FA6D9'), ('#46C8B8', '#6F97C9'),
    ('#2B6CB0', '#2E5588'), ('#6FA8EA', '#7FA6D9'), ('#2563AE', '#2E5588'),
    ('#1F579B', '#264A75'), ('#3182CE', '#2B5382'), ('#D45A68', '#A8434F'),
]

# orange-family rgba sweep (old accents → new gold)
RGBA_MAP = [
    (r'rgba\(251,\s*156,\s*27', 'rgba(201, 162, 75'),
    (r'rgba\(221,\s*126,\s*6', 'rgba(151, 117, 41'),
    (r'rgba\(224,\s*127,\s*0', 'rgba(151, 117, 41'),
    (r'rgba\(148,\s*163,\s*184,\s*0\.24\)', 'rgba(11, 31, 58, 0.10)'),
    (r'rgba\(163,\s*181,\s*216,\s*0\.14\)', 'rgba(233, 238, 248, 0.10)'),
    (r'rgba\(28,\s*41,\s*69', 'rgba(11, 31, 58'),
    (r'rgba\(212,\s*163,\s*115', 'rgba(201, 162, 75'),
]

# unique exact-value edits (token blocks + scale definitions)
EXACT = [
    # light surfaces → cream steps
    ('--app-bg: #f5f8fc;', '--app-bg: #F6F1E4;'),
    ('--surface: rgba(255, 255, 255, 0.9);', '--surface: rgba(253, 252, 249, 0.92);'),
    ('--surface-solid: #ffffff;', '--surface-solid: #FDFCF9;'),
    ('--surface-container: #f7f9fd;', '--surface-container: #FBF9F3;'),
    ('--surface-container-high: #eef2f9;', '--surface-container-high: #F0EADC;'),
    ('--surface-container-highest: #e3e9f3;', '--surface-container-highest: #E4DDCE;'),
    ('--input-bg: #ffffff;', '--input-bg: #FDFCF9;'),
    ('--input-border: #c3cddd;', '--input-border: #C9C2B2;'),
    ('--fg-muted: #47536e;', '--fg-muted: #3E4A63;'),
    ('--fg-subtle: #5d6b87;', '--fg-subtle: #586276;'),
    ('--ws-head-bg: linear-gradient(135deg, #13224d, #1d3168);', '--ws-head-bg: linear-gradient(135deg, #0B1F3A, #16305A);'),
    # light semantic: warn → gold family, info → navy-blue
    ('--warn: #9a6414;', '--warn: #7D6117;'),
    ('--warn-strong: #8a5a10;', '--warn-strong: #6E5218;'),
    ('--warn-bg: #fdf3df;', '--warn-bg: #F3EEDD;'),
    ('--warn-border: #f0dcb0;', '--warn-border: #E0D6B8;'),
    ('--info: #2563ae;', '--info: #2E5588;'),
    ('--info-strong: #1f579b;', '--info-strong: #264A75;'),
    ('--info-bg: #e9f1fc;', '--info-bg: #E9EFF7;'),
    ('--info-border: #c3d9f3;', '--info-border: #C5D5E8;'),
    # dark surfaces → navy steps
    ('--app-bg: #0e1424;', '--app-bg: #0D1A30;'),
    ('--brand-navy: #16234e;', '--brand-navy: #1A2C4D;'),
    ('--brand-navy-light: #22336b;', '--brand-navy-light: #24406E;'),
    ('--surface: rgba(24, 32, 54, 0.92);', '--surface: rgba(18, 33, 60, 0.92);'),
    ('--surface-solid: #182036;', '--surface-solid: #12213C;'),
    ('--surface-container: #1c2540;', '--surface-container: #182842;'),
    ('--surface-container-high: #232e4e;', '--surface-container-high: #1E3050;'),
    ('--surface-container-highest: #2b3759;', '--surface-container-highest: #26395C;'),
    ('--input-bg: #131a2e;', '--input-bg: #0F1B31;'),
    ('--input-border: #33405f;', '--input-border: #2C3B58;'),
    ('--ws-head-bg: linear-gradient(135deg, #0d1730, #16234e);', '--ws-head-bg: linear-gradient(135deg, #0A1526, #12213C);'),
    # dark semantic warn → gold family
    ('--warn: #f0c477;', '--warn: #D9BC7A;'),
    ('--warn-strong: #f6d193;', '--warn-strong: #E3CB8F;'),
    # nk scale (marketing) — comment text updated separately
    ('--color-nk-blue: #3182ce;', '--color-nk-blue: #2B5382;'),
    ('--color-nk-rose: #d45a68;', '--color-nk-rose: #A8434F;'),
    ('--color-nk-50: #fff6e8;', '--color-nk-50: #FAF7F0;'),
    ('--color-nk-100: #ffe9c7;', '--color-nk-100: #F1E6C8;'),
    ('--color-nk-200: #fdd49a;', '--color-nk-200: #E2CD9F;'),
    ('--color-nk-300: #fbbf6d;', '--color-nk-300: #D3B36B;'),
    ('--color-nk-400: #fb9c1b;', '--color-nk-400: #C9A24B;'),
    ('--color-nk-500: #e07f00;', '--color-nk-500: #B38F3C;'),
    ('--color-nk-600: #b86800;', '--color-nk-600: #977529;'),
    ('--color-nk-700: #945000;', '--color-nk-700: #86651E;'),
    ('--color-nk-950: #1d0e03;', '--color-nk-950: #1D1503;'),
]

total = 0

css_src = open(CSS).read()
for old, new in EXACT:
    n = css_src.count(old)
    if n:
        css_src = css_src.replace(old, new)
        total += n
    else:
        print(f'!! exact not found in css: {old}')
for old, new in HEX_MAP:
    pat = re.compile(re.escape(old), re.IGNORECASE)
    css_src, n = pat.subn(new, css_src)
    total += n
for pat, new in RGBA_MAP:
    css_src, n = re.subn(pat, new, css_src)
    total += n
# palette provenance comments
css_src = css_src.replace(
    '/* Logo orange scale (from the approved Alnokhba mark: A navy #142D62 +\n     orange gradient centered #FB9C1B). Marketing pages use these as\n     bg-nk-400 / text-nk-200 etc. */',
    '/* LOGO A gold scale (approved mark: navy #0B1F3A, gold #C9A24B,\n     cream #F6F1E4). Marketing pages use these as bg-nk-400 / text-nk-200 etc. */')
css_src = css_src.replace('--brand-navy: #0B1F3A;          /* logo navy (sampled from the mark) */',
                          '--brand-navy: #0B1F3A;          /* LOGO A kit navy */')
css_src = css_src.replace('--brand-gold: #86651E;          /* logo orange as TEXT on light: ≥4.5:1 */',
                          '--brand-gold: #86651E;          /* LOGO A gold darkened as TEXT on light: ≥4.5:1 (kit gold #C9A24B is 2.4:1 on white — never as text on white/cream) */')
css_src = css_src.replace('--brand-gold: #C9A24B;          /* logo orange as TEXT on dark: ≈7.5:1 */',
                          '--brand-gold: #C9A24B;          /* LOGO A kit gold as TEXT on dark: 7.25:1 */')
open(CSS, 'w').write(css_src)
print(f'index.css: {total} replacements')

# ── JSX sweep ──
files = glob.glob(f'{ROOT}/src/**/*.jsx', recursive=True) + glob.glob(f'{ROOT}/src/**/*.js', recursive=True)
jtotal = 0
for f in files:
    src = open(f, encoding='utf-8').read()
    n0 = jtotal
    for old, new in HEX_MAP:
        pat = re.compile(re.escape(old), re.IGNORECASE)
        src, n = pat.subn(new, src)
        jtotal += n
    for pat, new in RGBA_MAP:
        src, n = re.subn(pat, new, src)
        jtotal += n
    if jtotal != n0:
        open(f, 'w', encoding='utf-8').write(src)
        print(f'{os.path.relpath(f, ROOT)}: {jtotal - n0}')
print(f'JSX/JS total: {jtotal}')
print('grand total:', total + jtotal)
