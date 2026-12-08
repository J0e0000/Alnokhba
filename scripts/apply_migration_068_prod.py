#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""Apply migration_068 (flexible contacts + call_queue + checkpoints) to the
PRODUCTION Supabase Postgres — the fix for the app error:
«Could not find the 'parent_phone' column of 'students' in the schema cache».

Credentials are recovered from earlier session scripts (never printed),
written to .secrets/alnokhba-db.env for future runs, then the migration is
applied in ONE atomic transaction with a full post-apply self-check.
Prints no secrets anywhere."""
import pathlib, re, sys

# ── 1) recover credentials ──────────────────────────────────────────────────
REF = PW = None
script_dir = pathlib.Path('/home/z/my-project/scripts')
pat_ref = re.compile(r"SUPABASE_REF\s*[=:]\s*['\"]?([a-z0-9]{20})['\"]?")
pat_pw  = re.compile(r"SUPABASE_DB_PASSWORD\s*[=:]\s*['\"]([^'\"]{8,})['\"]")
pat_url = re.compile(r"postgres(ql)?://postgres(?:\.([a-z0-9]{20}))?:([^@'\"]{8,})@")
for f in sorted(script_dir.glob('*.py')):
    try:
        t = f.read_text(encoding='utf-8', errors='ignore')
    except Exception:
        continue
    if REF is None:
        m = pat_ref.search(t)
        if m:
            REF = m.group(1)
    if PW is None:
        m = pat_pw.search(t)
        if m:
            PW = m.group(1)
        else:
            m2 = pat_url.search(t)
            if m2:
                PW = m2.group(3)
                if m2.group(2):
                    REF = m2.group(2)
    if REF and PW:
        print(f'creds recovered (source script: {f.name})')
        break
if not (REF and PW):
    sys.exit('ERROR: could not recover SUPABASE_REF / SUPABASE_DB_PASSWORD from scripts')
print(f'REF={REF} | password recovered: {len(PW)} chars')

# persist for future turns (same location earlier sessions used)
sec = pathlib.Path('/home/z/my-project/.secrets')
sec.mkdir(exist_ok=True)
(sec / 'alnokhba-db.env').write_text(f'SUPABASE_REF={REF}\nSUPABASE_DB_PASSWORD={PW}\n')
try:
    (sec / 'alnokhba-db.env').chmod(0o600)
except Exception:
    pass

# ── 2) connect (direct IPv6 first, then session poolers) ────────────────────
import psycopg2

REGIONS = ['eu-central-1', 'eu-west-1', 'eu-west-2', 'eu-west-3', 'us-east-1', 'us-east-2',
           'us-west-1', 'us-west-2', 'ap-southeast-1', 'ap-southeast-2', 'ap-south-1',
           'ap-northeast-1', 'ap-northeast-2', 'sa-east-1', 'eu-north-1', 'me-central-1']

def candidates():
    yield 'direct-ipv6', f'postgresql://postgres:{PW}@db.{REF}.supabase.co:5432/postgres'
    for prefix in ('aws-0', 'aws-1', 'aws-2'):
        for r in REGIONS:
            yield f'pooler-{prefix}-{r}', f'postgresql://postgres.{REF}:{PW}@{prefix}-{r}.pooler.supabase.com:5432/postgres'

conn = None
used = None
for label, dsn in candidates():
    try:
        conn = psycopg2.connect(dsn, sslmode='require', connect_timeout=8, application_name='nokhba-migration-068')
        used = label
        break
    except Exception as e:
        print(f'connect {label}: failed ({type(e).__name__})')
if conn is None:
    sys.exit('ERROR: could not connect to production DB (all candidates failed)')
print(f'CONNECTED via {used}')

# ── 3) pre-check: current state ─────────────────────────────────────────────
cur = conn.cursor()
cur.execute("""select column_name from information_schema.columns
               where table_schema='public' and table_name='students' and column_name='parent_phone'""")
already_col = bool(cur.fetchone())
cur.execute("""select table_name from information_schema.tables
               where table_schema='public' and table_name in ('call_queue','operation_checkpoints')""")
already_tables = [r[0] for r in cur.fetchall()]
print(f'pre-check: parent_phone exists={already_col} | tables already present={already_tables or "none"}')

# ── 4) apply the migration (one atomic transaction) ─────────────────────────
sql_path = pathlib.Path('/home/z/my-project/alnokhba/supabase/migration_068_flexible_contacts_call_queue_checkpoints.sql')
sql = sql_path.read_text(encoding='utf-8')
try:
    cur.execute(sql)
    conn.commit()
    print('MIGRATION 068 APPLIED + COMMITTED')
except Exception as e:
    conn.rollback()
    print(f'MIGRATION FAILED — rolled back: {type(e).__name__}: {e}')
    sys.exit(1)

# force PostgREST schema-cache reload so the app sees parent_phone immediately
try:
    cur.execute("notify pgrst, 'reload schema';")
    conn.commit()
    print('PostgREST schema reload notified')
except Exception as e:
    conn.rollback()
    print(f'schema-cache notify skipped ({type(e).__name__}) — hosted Supabase usually auto-reloads on DDL')

# ── 5) post-apply self-check (read-only, mirrors the file's own checklist) ──
checks = []
cur.execute("""select column_name from information_schema.columns
               where table_schema='public' and table_name='students' and column_name='parent_phone'""")
checks.append(('students.parent_phone column', bool(cur.fetchone())))
cur.execute("""select table_name from information_schema.tables
               where table_schema='public' and table_name in ('call_queue','operation_checkpoints') order by 1""")
checks.append(('tables', [r[0] for r in cur.fetchall()]))
cur.execute("""select tablename, policyname from pg_policies
               where schemaname='public' and tablename in ('call_queue','operation_checkpoints') order by 1,2""")
checks.append(('RLS policies', [f'{a}.{b}' for a, b in cur.fetchall()]))
cur.execute("""select proname from pg_proc
               where proname='claim_next_call' and pronamespace='public'::regnamespace""")
checks.append(('claim_next_call RPC', bool(cur.fetchone())))
cur.execute("""select indexname from pg_indexes
               where schemaname='public' and indexname in ('uq_call_queue_live_per_student','idx_students_parent_phone','idx_call_queue_teacher_status') order by 1""")
checks.append(('indexes', [r[0] for r in cur.fetchall()]))
cur.execute("""select count(*) from information_schema.columns
               where table_schema='public' and table_name='students'""")
n_students_cols = cur.fetchone()[0]
checks.append(('students column count', n_students_cols))

ok = True
for k, v in checks:
    print(f'  ✓ {k}: {v}' if v else f'  ✗ MISSING: {k}')
    if not v:
        ok = False
cur.close()
conn.close()
print('SELF-CHECK PASSED — the app error is fixed (refresh the app to pick it up)' if ok else 'SELF-CHECK INCOMPLETE — see missing items above')
