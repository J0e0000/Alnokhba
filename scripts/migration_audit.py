#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""Migration audit — which repo migrations are present in the live Supabase.

Uses ONLY the publishable (anon) key via PostgREST read probes:
  - table  exists : GET /rest/v1/<t>?select=*&limit=0          -> 200
  - column exists : GET /rest/v1/<t>?select=<c>&limit=0        -> 200 (4xx -> missing)
  - functions     : NOT probed (PostgREST calls would EXECUTE them)
                    -> collected as 'needs-db-verify'
  - column DEFAULTs: not visible via REST -> 'needs-db-verify'
Read-only against user data: limit=0 select probes never execute business logic.
"""
import json, re, pathlib, urllib.request, urllib.error, sys

BASE = 'https://pbsythpzncjoafpmijyd.supabase.co'
KEY = 'sb_publishable_rxPYaugTvgGTF8ZNOJu5Tg_CODwQ9GS'
HDRS = {'apikey': KEY, 'Authorization': 'Bearer ' + KEY, 'Content-Type': 'application/json'}

def rest(path, method='GET', body=None):
    req = urllib.request.Request(BASE + path, headers=HDRS, method=method,
                                 data=json.dumps(body).encode() if body is not None else None)
    try:
        with urllib.request.urlopen(req, timeout=25) as r:
            return r.status, r.read().decode()
    except urllib.error.HTTPError as e:
        return e.code, e.read().decode()
    except Exception as e:
        return -1, str(e)

SQL = pathlib.Path('/home/z/my-project/supabase')
files = sorted(SQL.glob('migration_*.sql'))
bundle = SQL / 'APPLY-ALL-049-050-051-052.sql'
if bundle.exists():
    files.append(bundle)

pat_table = re.compile(r'create\s+table\s+(?:if\s+not\s+exists\s+)?(?:public\.)?"?([a-zA-Z_][a-zA-Z0-9_]*)"?', re.I)
pat_col_nl = re.compile(r'alter\s+table\s+(?:only\s+)?(?:public\.)?"?([a-zA-Z_][a-zA-Z0-9_]*)"?\s*\n\s*add\s+column\s+(?:if\s+not\s+exists\s+)?"?([a-zA-Z_][a-zA-Z0-9_]*)"?', re.I)
pat_col_1l = re.compile(r'alter\s+table\s+(?:only\s+)?(?:public\.)?"?([a-zA-Z_][a-zA-Z0-9_]*)"?\s+add\s+column\s+(?:if\s+not\s+exists\s+)?"?([a-zA-Z_][a-zA-Z0-9_]*)"?', re.I)
pat_func = re.compile(r'create\s+(?:or\s+replace\s+)?function\s+(?:public\.)?"?([a-zA-Z_][a-zA-Z0-9_]*)"?\s*\(', re.I)
pat_def = re.compile(r'alter\s+table\s+(?:only\s+)?(?:public\.)?"?([a-zA-Z_][a-zA-Z0-9_]*)"?\s*\n?\s*alter\s+column\s+"?([a-zA-Z_][a-zA-Z0-9_]*)"?\s*\n?\s*set\s+default', re.I)

mig = {}
all_tables, all_cols, all_funcs, all_defs = {}, {}, {}, {}
for f in files:
    txt = f.read_text(errors='ignore')
    d = {'tables': set(), 'cols': set(), 'funcs': set(), 'defs': set()}
    for m in pat_table.finditer(txt):
        d['tables'].add(m.group(1))
    for pat in (pat_col_nl, pat_col_1l):
        for m in pat.finditer(txt):
            d['cols'].add((m.group(1), m.group(2)))
    for m in pat_func.finditer(txt):
        d['funcs'].add(m.group(1))
    for m in pat_def.finditer(txt):
        d['defs'].add((m.group(1), m.group(2)))
    mig[f.name] = d
    for t in d['tables']:
        all_tables.setdefault(t, set()).add(f.name)
    for tc in d['cols']:
        all_cols.setdefault(tc, set()).add(f.name)
    for fn in d['funcs']:
        all_funcs.setdefault(fn, set()).add(f.name)
    for tc in d['defs']:
        all_defs.setdefault(tc, set()).add(f.name)

nt = sum(len(d['tables']) for d in mig.values())
print(f'parsed {len(files)} migration files | create-table statements: {nt} | distinct tables: {len(all_tables)} | distinct column-adds: {len(all_cols)} | distinct functions: {len(all_funcs)} | default-alters: {len(all_defs)}')

# ── probe tables ──
table_state = {}
for t in all_tables:
    code, _ = rest(f'/rest/v1/{t}?select=*&limit=0')
    table_state[t] = code

# ── probe columns (only where table reachable) ──
col_state = {}
for (t, c) in all_cols:
    if table_state.get(t) != 200:
        col_state[(t, c)] = f'table={table_state.get(t)}'
        continue
    code, _ = rest(f'/rest/v1/{t}?select={c}&limit=0')
    col_state[(t, c)] = code

missing_tables = {t: v for t, v in table_state.items() if v != 200}
missing_cols = {tc: v for tc, v in col_state.items() if v != 200}

print('\n── TABLES ──')
ok_t = [t for t, v in table_state.items() if v == 200]
print(f'present ({len(ok_t)}): {", ".join(sorted(ok_t))}')
if missing_tables:
    print(f'MISSING ({len(missing_tables)}): {missing_tables}')
else:
    print('missing: NONE')

print('\n── COLUMNS ──')
if missing_cols:
    for (t, c), v in sorted(missing_cols.items()):
        print(f'MISSING {t}.{c} ({v})  <- created by: {", ".join(sorted(all_cols[(t, c)]))}')
else:
    print('missing: NONE — every column added by any migration exists')

# ── per-migration verdict (table/column evidence only) ──
print('\n── PER-MIGRATION VERDICT (table+column evidence) ──')
def verdict(name, d):
    miss = [t for t in d['tables'] if table_state.get(t) != 200]
    miss += [f'{t}.{c}' for (t, c) in d['cols'] if col_state.get((t, c)) != 200]
    if d['tables'] or d['cols']:
        return 'APPLIED' if not miss else f'INCOMPLETE missing={miss}'
    return 'no table/col artifacts (function-only -> db-verify)'

for name, d in mig.items():
    print(f'{verdict(name, d):<58} {name}')

print('\n── FUNCTION-ONLY / DEFAULT CHECKS NEEDING DB ACCESS ──')
for fn in sorted(all_funcs):
    print(f'function public.{fn}()  (from {", ".join(sorted(all_funcs[fn]))})')
for (t, c) in sorted(all_defs):
    print(f'default on {t}.{c}  (from {", ".join(sorted(all_defs[(t, c)]))})')

json.dump({'tables': table_state,
           'cols': {f'{t}.{c}': v for (t, c), v in col_state.items()},
           'missing_tables': missing_tables, 'missing_cols': {f'{t}.{c}': v for (t, c), v in missing_cols.items()}},
          open('/home/z/my-project/scripts/migration_audit_out.json', 'w'), indent=1)
print('\nsaved: scripts/migration_audit_out.json')
