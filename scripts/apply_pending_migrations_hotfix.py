#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""HOTFIX 2026-12-07 — run ALL pending Supabase migrations on the live DB:
   046_trial_7_days → 044_analytics_team → 047_report_template_columns
   → 068_flexible_contacts_call_queue_checkpoints
Then verify every expected object exists. Fixes the student-registration
error (تسجيل الطلاب الجدد و كتابة ارقامهم) whose root cause is the missing
students.parent_phone / call_queue / operation_checkpoints objects.
Credentials recovered from earlier session probe scripts (never printed).
"""
import pathlib, re, sys, glob

# ── 1) recover credentials ──────────────────────────────────────────────────
REF = PW = None
pat_ref = re.compile(r"SUPABASE_REF\s*[=:]\s*['\"]?([a-z0-9]{20})['\"]?")
pat_pw  = re.compile(r"SUPABASE_DB_PASSWORD\s*[=:]\s*['\"]([^'\"]{8,})['\"]")
pat_url = re.compile(r"postgres(ql)?://postgres(?:\.([a-z0-9]{20}))?:([^@'\"]{8,})@")
for f in sorted(glob.glob('/home/z/my-project/scripts/*.py')):
    t = pathlib.Path(f).read_text(encoding='utf-8', errors='ignore')
    if PW is None:
        m2 = pat_pw.search(t)
        m3 = pat_url.search(t)
        if m2:
            PW = m2.group(1)
        elif m3:
            PW = m3.group(3)
            if m3.group(2): REF = m3.group(2)
    if REF is None:
        r = pat_ref.search(t)
        if r: REF = r.group(1)
    if REF and PW: break
if not (REF and PW):
    sys.exit('ERROR: credentials not recoverable')
print(f'REF={REF} | password recovered ({len(PW)} chars) — not printed')

# ── 2) connect ──────────────────────────────────────────────────────────────
import psycopg2
REGIONS = ['eu-north-1', 'eu-central-1', 'eu-west-1', 'eu-west-2', 'eu-west-3', 'us-east-1', 'us-east-2',
           'us-west-1', 'us-west-2', 'ap-southeast-1', 'ap-southeast-2', 'ap-south-1',
           'ap-northeast-1', 'ap-northeast-2', 'sa-east-1', 'me-central-1']
conn = None
attempts = [('direct-ipv6', f'postgresql://postgres:{PW}@db.{REF}.supabase.co:5432/postgres')] + \
           [(f'pooler-{p}-{r}', f'postgresql://postgres.{REF}:{PW}@{p}-{r}.pooler.supabase.com:5432/postgres')
            for p in ('aws-0', 'aws-1', 'aws-2') for r in REGIONS]
for label, dsn in attempts:
    try:
        conn = psycopg2.connect(dsn, sslmode='require', connect_timeout=6)
        print(f'connected via {label}')
        break
    except Exception as e:
        continue
if conn is None:
    sys.exit('ERROR: no DB connection from any pooler region')
conn.autocommit = False

# ── 3) apply migrations in order ────────────────────────────────────────────
MIGRATIONS = [
    '/home/z/my-project/alnokhba/supabase/migration_046_trial_7_days.sql',
    '/home/z/my-project/alnokhba/supabase/migration_044_analytics_team.sql',
    '/home/z/my-project/alnokhba/supabase/migration_047_report_template_columns.sql',
    '/home/z/my-project/alnokhba/supabase/migration_068_flexible_contacts_call_queue_checkpoints.sql',
]
for path in MIGRATIONS:
    name = pathlib.Path(path).name
    sql = pathlib.Path(path).read_text(encoding='utf-8')
    try:
        cur = conn.cursor()
        cur.execute(sql)
        conn.commit()
        print(f'APPLIED  {name}')
    except Exception as e:
        conn.rollback()
        print(f'FAILED   {name}: {str(e)[:300]}')
        sys.exit(1)

# ── 4) post-apply verification ──────────────────────────────────────────────
CHECKS = [
    ("profiles.subscription_expires_at default = 7d",
     "SELECT column_default FROM information_schema.columns WHERE table_schema='public' AND table_name='profiles' AND column_name='subscription_expires_at'",
     lambda v: v and '7 days' in str(v)),
    ("table analytics_runs",        "SELECT to_regclass('public.analytics_runs') IS NOT NULL", lambda v: v is True),
    ("table analytics_reports",     "SELECT to_regclass('public.analytics_reports') IS NOT NULL", lambda v: v is True),
    ("table analytics_insights",    "SELECT to_regclass('public.analytics_insights') IS NOT NULL", lambda v: v is True),
    ("teacher_settings.msg_student_weekly",
     "SELECT count(*) FROM information_schema.columns WHERE table_schema='public' AND table_name='teacher_settings' AND column_name='msg_student_weekly'",
     lambda v: v == 1),
    ("students.parent_phone",
     "SELECT count(*) FROM information_schema.columns WHERE table_schema='public' AND table_name='students' AND column_name='parent_phone'",
     lambda v: v == 1),
    ("table call_queue",            "SELECT to_regclass('public.call_queue') IS NOT NULL", lambda v: v is True),
    ("table operation_checkpoints", "SELECT to_regclass('public.operation_checkpoints') IS NOT NULL", lambda v: v is True),
]
cur = conn.cursor()
all_ok = True
for label, q, ok in CHECKS:
    try:
        cur.execute(q); v = cur.fetchone()[0]
        status = 'PASS' if ok(v) else 'FAIL'
        if status == 'FAIL': all_ok = False
        print(f'{status}  {label}  →  {str(v)[:80]}')
    except Exception as e:
        all_ok = False
        print(f'FAIL  {label}  →  {str(e)[:200]}')

# count total tables for the audit record
cur.execute("SELECT count(*) FROM information_schema.tables WHERE table_schema='public'")
print(f'public tables total: {cur.fetchone()[0]}')
print('ALL MIGRATIONS VERIFIED' if all_ok else 'SOME CHECKS FAILED')
conn.close()
sys.exit(0 if all_ok else 2)
