#!/usr/bin/env python3
"""unslop audit — scoped to the operator's task: emoji-as-icons/labels, glows,
gradient text, purple gradients, in the teacher/student UI (frontend/src).
Output: grouped findings with file:line, one line each (signs.md format)."""
import re, os, sys

SRC = '/home/z/my-project/frontend/src'
EXTS = ('.js', '.jsx', '.ts', '.tsx')

# emoji / pictograph ranges (as ICONS or LABEL decoration; excludes pure Arabic text)
EMOJI_RE = re.compile(
    '['
    '\U0001F000-\U0001FAFF'   # symbols, objects, food, activity, travel, flags, medals
    '\U00002600-\U000027BF'   # misc symbols + dingbats (⚠ ★ ✨ ⬆ …)
    '\U00002B00-\U00002BFF'   # arrows/stars (⭐ ⬛)
    '\U0001F1E6-\U0001F1FF'   # flags
    '\U00002190-\U000021FF'   # arrows (only when standalone emoji-styled — flagged separately)
    '\U0000FE0F'              # variation selector (emoji styling)
    '\U00002705\U0000274C\U0000274E\U00002757\U00002753'  # ✅❌❎❗❓
    ']'
)

GRADIENT_TEXT = re.compile(r'bg-clip-text|text-transparent|background-clip:\s*text')
GLOW = re.compile(r'shadow-\[[^\]]*(?:139,92,246|168,85,247|217,70,239|59,130,246|124,58,237)[^\]]*\]|drop-shadow-\[|glow', re.I)
PURPLE_GRAD = re.compile(r'(?:from|via|to)-(?:purple|violet|fuchsia)[-0-9]*', re.I)
GRADIENT_ANY = re.compile(r'bg-gradient-to-|linear-gradient|radial-gradient')
PULSE = re.compile(r'animate-pulse|animate-ping')
HOVER_SCALE = re.compile(r'hover:scale-|transition-all')

# how to print matches in a line
def line_of(text, pos):
    line = text.count('\n', 0, pos) + 1
    return line

def scan(pattern, label, text, fname, flags=0, exclude=None):
    hits = []
    for m in pattern.finditer(text):
        s = m.group(0)
        if exclude and exclude.search(s):
            continue
        ln = line_of(text, m.start())
        hits.append((fname, ln, label, s[:70]))
    return hits

findings = []
files = []
for root, dirs, fns in os.walk(SRC):
    dirs[:] = [d for d in dirs if d not in ('node_modules',)]
    for fn in fns:
        if fn.endswith(EXTS):
            files.append(os.path.join(root, fn))

emoji_hits, gt_hits, glow_hits, pg_hits, ga_hits, mo_hits = [], [], [], [], [], []
for f in files:
    try:
        text = open(f, encoding='utf-8').read()
    except Exception:
        continue
    rel = os.path.relpath(f, SRC)
    # emoji — count per char for grouping
    for m in EMOJI_RE.finditer(text):
        ch = m.group(0)
        if ch == '\ufe0f':
            continue  # selector counted with its base
        ln = line_of(text, m.start())
        emoji_hits.append((rel, ln, 'EMOJI', f'{ch} U+{ord(ch[0]):04X}'))
    emoji_hits.sort(key=lambda x: x[0])
    gt_hits += scan(GRADIENT_TEXT, 'GRADIENT_TEXT', text, rel)
    glow_hits += scan(GLOW, 'GLOW', text, rel)
    pg_hits += scan(PURPLE_GRAD, 'PURPLE_GRADIENT', text, rel)
    ga_hits += scan(GRADIENT_ANY, 'GRADIENT(any)', text, rel)
    mo_hits += scan(PULSE, 'MOTION(loop)', text, rel) + scan(HOVER_SCALE, 'MOTION(scale/all)', text, rel)

def report(name, hits, limit=200):
    print(f'\n### {name}: {len(hits)}')
    for h in hits[:limit]:
        print(f'{h[0]}:{h[1]}  {h[2]}  {h[3]}')

report('EMOJI (as icon/label)', emoji_hits)
report('GRADIENT TEXT', gt_hits)
report('GLOW shadows', glow_hits)
report('PURPLE/VIOLET/FUCHSIA gradient stops', pg_hits)
report('ALL gradients (context)', ga_hits)
report('LOOPING motion / scale / transition-all', mo_hits)
print('\nfiles scanned:', len(files))
