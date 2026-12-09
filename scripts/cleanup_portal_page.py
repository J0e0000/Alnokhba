#!/usr/bin/env python3
"""Cleanup pass on the rewritten PublicQRPage.jsx:
- delete Shell / SectionCard / StatPill / InfoLine / EmptyLine (old render)
- delete the old inline style-constant block, keeping only what
  OnlineExamPlayer uses (NAVY, GOLD, GOLD_HOVER, goldBtn)
- delete formatDate/formatDateTime (replaced by portal/format.js) if unused
"""
import re

P = "/home/z/my-project/frontend/src/pages/PublicQRPage.jsx"
s = open(P, encoding="utf-8").read()

# 1. Delete the small presentational components block (Shell..EmptyLine),
#    keeping OnlineExamPlayer which follows them.
m = re.search(r"// ═+\n// Small presentational components\n// ═+\n(.*?)// ── مشغّل الامتحان الأونلاين", s, re.S)
assert m, "components block not found"
block = m.group(1)
kept = "\n".join(
    ln for ln in block.split("\n")
    if ln.startswith("// ── ") or ln.startswith("// ═")  # keep section banner comments
)
s = s[:m.start()] + kept + "\n" + s[m.end():]

# 2. Delete the old design-token/style constants, keep OnlineExamPlayer deps.
m = re.search(r"// ═+\n// Design tokens.*$", s, re.S)
assert m, "design tokens block not found"
kept_styles = """// ═══════════════════════════════════════════════════════════════
// Style constants still used by OnlineExamPlayer (057) — everything else
// moved to portal/portal.css (Appendix A design system).
// ═══════════════════════════════════════════════════════════════

const NAVY = '#0B1F3A'
const GOLD = '#86651E'
const GOLD_HOVER = '#6E5218'

const goldBtn = {
  background: `linear-gradient(135deg, ${GOLD} 0%, ${GOLD_HOVER} 100%)`,
  color: NAVY, border: 'none', borderRadius: '14px', padding: '12px 32px',
  fontSize: '14px', fontWeight: 800, cursor: 'pointer', fontFamily: "'Cairo', sans-serif",
  width: '100%', maxWidth: '260px',
}
"""
s = s[:m.start()] + kept_styles

# 3. Drop formatDate/formatDateTime when nothing references them anymore.
for fn in ("formatDate", "formatDateTime"):
    uses = len(re.findall(rf"\b{fn}\(", s))
    if uses == 1:  # only its own definition
        s = re.sub(rf"function {fn}\(d\) \{{.*?\n\}}\n\n", "", s, flags=re.S)

open(P, "w", encoding="utf-8").write(s)
print("chars now:", len(s), "lines:", s.count("\n") + 1)
