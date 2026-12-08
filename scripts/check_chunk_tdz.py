#!/usr/bin/env python3
"""Structural proof on the PRODUCTION chunk: the function passed as onClick to
«مراجعة اللي لسه» must be DECLARED before the first early return that renders
the summary view. Re-run against dist (pre-deploy) and live (post-deploy)."""
import re, sys, glob

path = sys.argv[1]
s = open(path, encoding='utf-8').read()

anchor = s.find('مراجعة اللي لسه')
if anchor < 0:
    print('NO ANCHOR — wrong chunk?'); sys.exit(2)
# Backtrack from the anchor to its onClick=<name>
seg = s[max(0, anchor - 700):anchor]
m = re.findall(r'onClick:([A-Za-z_$][\w$]*)', seg)
if not m:
    print('onClick binding not found'); sys.exit(2)
name = m[-1]
print('onClick binding name:', name)

# Find the declarator position for that name: `,name=` / `(name=` / `;name=` / ` let name`
decl = None
for pat in (r'[;,(]\s*' + re.escape(name) + r'\s*=', r'\b(?:let|const|var|,)\s*' + re.escape(name) + r'\s*='):
    mm = re.search(pat, s)
    if mm:
        decl = mm.start(); break
# Early return that renders the summary component: `return(0,l.jsx)(XX,{})` —
# find first `return(0,l.jsx)(` at top-level statement position (follows `;`)
er = None
for mm in re.finditer(r'[;}]if\(![A-Za-z_$][\w$]*\|\|![A-Za-z_$][\w$]*\.length\)return null;', s):
    er = mm.end(); break

print('declarator pos:', decl, '| early-return-block ends at:', er)
if decl is None or er is None:
    print('VERDICT: INCONCLUSIVE (pattern not found)'); sys.exit(2)
ok = decl < er
print('VERDICT:', 'PASS ✅ — binding initialized before any summary early return' if ok
      else 'FAIL ❌ — binding is still declared after the early return (TDZ live)')
sys.exit(0 if ok else 1)
