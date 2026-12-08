#!/usr/bin/env python3
"""Definitive migration audit: extract every `create table ... public.X` from
supabase/migration_*.sql and probe each against the live DB."""
import os
import re
import json
import pathlib
import urllib.request

REF = "pbsythpzncjoafpmijyd"
API = f"https://api.supabase.com/v1/projects/{REF}/database/query"
SUPA = pathlib.Path("/home/z/my-project/supabase")

def q(sql):
    req = urllib.request.Request(
        API, data=json.dumps({"query": sql}).encode("utf-8"),
        headers={"Authorization": f"Bearer {os.environ['SB_PAT']}", "Content-Type": "application/json"},
        method="POST")
    try:
        with urllib.request.urlopen(req, timeout=60) as r:
            return r.status, json.loads(r.read().decode())
    except urllib.error.HTTPError as e:
        return e.code, e.read().decode()[:300]

# 1) collect every create-table name + its source file
pat = re.compile(r'create\s+table\s+(?:if\s+not\s+exists\s+)?public\.([a-zA-Z0-9_]+)', re.I)
wanted = {}  # table -> [files]
for f in sorted(SUPA.glob("migration_*.sql")):
    if "DEPRECATED" in f.name:
        continue
    for m in pat.finditer(f.read_text(encoding="utf-8")):
        wanted.setdefault(m.group(1), []).append(f.name)
print(f"migrations declare {len(wanted)} distinct public tables")

# 2) get actual tables in one shot
code, body = q("select table_name from information_schema.tables where table_schema='public'")
existing = {r["table_name"] for r in body} if code in (200, 201) else set()
print(f"live DB has {len(existing)} public tables\n")

missing = {t: f for t, f in wanted.items() if t not in existing}
if missing:
    print("MISSING TABLES:")
    for t, files in sorted(missing.items()):
        print(f"  - {t}  (from: {', '.join(sorted(set(files)))})")
else:
    print("MISSING TABLES: none — every table declared by every migration exists live")
