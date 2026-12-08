#!/usr/bin/env python3
"""Final broad migration audit: probe representative objects from across the
whole migration range (002..068) on the live Supabase project."""
import json
import os
import urllib.request

REF = "pbsythpzncjoafpmijyd"
API = f"https://api.supabase.com/v1/projects/{REF}/database/query"

PROBES = [
    # (migration file, check SQL, expected minimum)
    ("002_full_features", "select count(*) n from information_schema.tables where table_schema='public' and table_name in ('students','groups','sessions','attendance','settings')", 5),
    ("003_session_logs", "select count(*) n from information_schema.tables where table_schema='public' and table_name='session_logs'", 1),
    ("005_realtime", "select count(*) n from pg_publication_tables where pubname='supabase_realtime'", 1),
    ("010_feature_unlocks", "select count(*) n from information_schema.tables where table_schema='public' and table_name='feature_unlocks'", 1),
    ("013/014 QR", "select count(*) n from information_schema.tables where table_schema='public' and table_name in ('student_qr_tokens')", 1),
    ("015 portal", "select count(*) n from information_schema.tables where table_schema='public' and table_name='portal_settings'", 1),
    ("050 centers", "select count(*) n from information_schema.tables where table_schema='public' and table_name='centers'", 1),
    ("055/056/057 exams+homework", "select count(*) n from information_schema.tables where table_schema='public' and table_name in ('exams','exam_questions','exam_attempts','homework','homework_submissions')", 4),
    ("064 multi-group", "select count(*) n from information_schema.columns where table_schema='public' and table_name='students' and column_name in ('group_ids')", 1),
    ("066 merge", "select count(*) n from information_schema.tables where table_schema='public' and table_name='merge_log'", 1),
    ("042/043 workspace team", "select count(*) n from information_schema.tables where table_schema='public' and table_name in ('team_members','workspace_invites')", 1),
    ("049/060 private", "select count(*) n from information_schema.tables where table_schema='public' and table_name in ('app_config','operation_logs')", 0),
    ("067 flexible phones prep", "select count(*) n from information_schema.columns where table_schema='public' and table_name='students' and column_name in ('phone','guardian_phone')", 1),
    ("044 analytics (new)", "select count(*) n from information_schema.tables where table_schema='public' and table_name in ('analytics_runs','analytics_reports','analytics_insights')", 3),
    ("046 trial 7d (new)", "select count(*) n from information_schema.columns where table_schema='public' and table_name='profiles' and column_name='subscription_expires_at' and column_default like '%7 days%'", 1),
    ("047 report col (new)", "select count(*) n from information_schema.columns where table_schema='public' and table_name='teacher_settings' and column_name='msg_student_weekly'", 1),
    ("068 contacts/queue (new)", "select count(*) n from information_schema.tables where table_schema='public' and table_name in ('call_queue','operation_checkpoints')", 2),
    ("068 parent_phone (new)", "select count(*) n from information_schema.columns where table_schema='public' and table_name='students' and column_name='parent_phone'", 1),
]

def q(sql):
    req = urllib.request.Request(
        API,
        data=json.dumps({"query": sql}).encode("utf-8"),
        headers={"Authorization": f"Bearer {os.environ['SB_PAT']}", "Content-Type": "application/json"},
        method="POST",
    )
    try:
        with urllib.request.urlopen(req, timeout=60) as r:
            return r.status, json.loads(r.read().decode())
    except urllib.error.HTTPError as e:
        return e.code, e.read().decode()[:300]

total_tables = q("select count(*) n from information_schema.tables where table_schema='public'")[1]
print(f"public tables total: {total_tables}")
fails = 0
for name, sql, expect in PROBES:
    code, body = q(sql)
    got = body[0]["n"] if code in (200, 201) and isinstance(body, list) and body else -1
    ok = got >= expect
    if not ok:
        fails += 1
    print(f"{'PASS' if ok else 'FAIL'}  {name}: got={got} expect>={expect}")
print(f"\nFINAL AUDIT: {'ALL PASS' if fails == 0 else f'{fails} FAILURES'}")
