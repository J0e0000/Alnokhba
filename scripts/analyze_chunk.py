#!/usr/bin/env python3
"""Analyze the live minified MessageQueueModal chunk around the crash offsets."""
import re, sys

P = "/home/z/my-project/.tmp-diag/mqm.js"
s = open(P, encoding="utf-8").read()
print("chunk length:", len(s))

def show(off, ctx=420, label=""):
    lo, hi = max(0, off - ctx), min(len(s), off + ctx)
    print(f"\n--- {label} @{off} [{lo}:{hi}] ---")
    print(s[lo:hi])

show(5341, label="Se crash site")
show(577, label="m (caller)")

# every declaration of _e and every use position
print("\n--- _e occurrences ---")
for m in re.finditer(r"\b_e\b", s):
    start = m.start()
    # show 60 chars before for context
    print(f"@{start}: ...{s[max(0,start-70):start+50]}...")

print("\n--- all top-level const/let/function names (first 200 chars each) ---")
for m in re.finditer(r"(?:^|[;}])(?:const|let|var|function)\s+([A-Za-z_$][\w$]*)", s):
    print(f"@{m.start()}: {m.group(0)[:90]}")

print("\n--- import lines ---")
print(s[:400])
