#!/usr/bin/env python3
"""unslop audit v2 — classifies emoji properly:
PICTOGRAPH (real emoji-as-icon/label — slop per skill) vs TYPOGRAPHIC (arrows/checks — normal text)."""
import re, os
from collections import Counter, defaultdict

SRC = '/home/z/my-project/frontend/src'
EXTS = ('.js', '.jsx', '.ts', '.tsx')

# real pictographic emoji (the slop set) — misc symbols/pictographs EXCLUDING plain arrows/checks/dingbat text glyphs
PICTO_RE = re.compile(
    '['
    '\U0001F000-\U0001FAFF'      # all pictographs (🎲💳📄🏆🥇🔥🚀📊…)
    '\U00002600-\U000026FF'      # misc symbols ☀⚙⚠♻⚖ (weather/zodiac/objects) — mostly slop as icons
    '\U0001F1E6-\U0001F1FF'      # flags
    '\u2705\u274C\u274E\u2B50\u2728\u26A1\u2757'  # ✅❌❎⭐✨⚡❗
    ']'
)
TYPO_RE = re.compile('[\u2190-\u21FF\u2700-\u27BF\u2713\u2717\u2715\u25B6\u25C0\u26F6\u203C\u2049]')

GRADIENT_TEXT = re.compile(r'bg-clip-text|text-transparent|background-clip:\s*text')
GLOW = re.compile(r'shadow-\[[^\]]*(?:139,92,246|168,85,247|217,70,239|59,130,246|124,58,237)[^\]]*\]|drop-shadow-\[[^\]]*(?:139,92,246|168,85,247|217,70,239)[^\]]*\]')
PURPLE_GRAD = re.compile(r'(?:from|via|to)-(?:purple|violet|fuchsia)[-0-9]*', re.I)

per_file = defaultdict(lambda: Counter())
detail = defaultdict(list)
grad_hits, glow_hits, purp_hits = [], [], []

for root, dirs, fns in os.walk(SRC):
    dirs[:] = [d for d in dirs if d != 'node_modules']
    for fn in fns:
        if not fn.endswith(EXTS):
            continue
        f = os.path.join(root, fn)
        try:
            text = open(f, encoding='utf-8').read()
        except Exception:
            continue
        rel = os.path.relpath(f, SRC)
        top = rel.split('/')[0] if '/' in rel else '(root)'
        for m in PICTO_RE.finditer(text):
            ch = m.group(0)
            ln = text.count('\n', 0, m.start()) + 1
            per_file[top]['picto'] += 1
            per_file[rel]['picto'] += 1
            detail[rel].append(f'{ln}:{ch} U+{ord(ch[0]):04X}')
        for m in TYPO_RE.finditer(text):
            per_file[top]['typo'] += 1
        for m in GRADIENT_TEXT.finditer(text):
            ln = text.count('\n', 0, m.start()) + 1
            grad_hits.append(f'{rel}:{ln} {m.group(0)}')
            per_file[top]['gradtext'] += 1
        for m in GLOW.finditer(text):
            ln = text.count('\n', 0, m.start()) + 1
            glow_hits.append(f'{rel}:{ln} {m.group(0)[:60]}')
            per_file[top]['glow'] += 1
        for m in PURPLE_GRAD.finditer(text):
            ln = text.count('\n', 0, m.start()) + 1
            purp_hits.append(f'{rel}:{ln} {m.group(0)}')
            per_file[top]['purple'] += 1

print('=== per TOP-LEVEL DIR (picto emoji / typographic / gradtext / glow / purple) ===')
for top, c in sorted(per_file.items(), key=lambda kv: -kv[1]['picto']):
    if top in ('areas', 'centers', 'shell', '(root)', 'exams', 'lib', 'components') or 'picto' in c:
        print(f"{top:14s} picto={c['picto']:4d} typo={c['typo']:4d} gradtext={c['gradtext']:3d} glow={c['glow']:3d} purple={c['purple']:3d}")

print('\n=== PICTO EMOJI per FILE (slop candidates) ===')
for rel, c in sorted(per_file.items(), key=lambda kv: -kv[1]['picto']):
    if c['picto']:
        chars = Counter(d.split(':')[1].split(' ')[0] for d in detail[rel])
        top_chars = ' '.join(f'{ch}x{n}' for ch, n in chars.most_common(8))
        print(f"{rel:44s} {c['picto']:4d}  {top_chars}")

print(f'\n=== GRADIENT TEXT: {len(grad_hits)} ===')
for h in grad_hits[:40]: print(h)
print(f'\n=== GLOW: {len(glow_hits)} ===')
for h in glow_hits[:40]: print(h)
print(f'\n=== PURPLE GRADIENTS: {len(purp_hits)} ===')
for h in purp_hits[:40]: print(h)

# find leaderboard
print('\n=== leaderboard files ===')
for root, dirs, fns in os.walk(SRC):
    for fn in fns:
        if 'leader' in fn.lower() or 'rank' in fn.lower():
            print(os.path.join(root, fn))
