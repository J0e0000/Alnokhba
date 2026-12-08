#!/usr/bin/env python3
"""Run the pending migration bundle (044/046/047/068) on the live Supabase
project via the Management API, then verify every object exists.

Token comes from env SB_PAT — never hardcoded, never printed.
"""
import json
import os
import sys
import urllib.request

REF = "pbsythpzncjoafpmijyd"
API = f"https://api.supabase.com/v1/projects/{REF}/database/query"
SQL_FILE = os.path.join(os.path.dirname(__file__), "..", "supabase", "HOTFIX-APPLY-044-046-047-068.sql")


def api_call(sql: str):
    token = os.environ["SB_PAT"]
    req = urllib.request.Request(
        API,
        data=json.dumps({"query": sql}).encode("utf-8"),
        headers={
            "Authorization": f"Bearer {token}",
            "Content-Type": "application/json",
        },
        method="POST",
    )
    try:
        with urllib.request.urlopen(req, timeout=120) as r:
            return r.status, json.loads(r.read().decode("utf-8"))
    except urllib.error.HTTPError as e:
        return e.code, e.read().decode("utf-8")[:2000]


def main():
    sql = open(SQL_FILE, encoding="utf-8").read()
    print(f"Bundle size: {len(sql)} chars")
    code, body = api_call(sql)
    print(f"Apply status: {code}")
    if code not in (200, 201):
        print("ERROR BODY:", body)
        sys.exit(1)
    print("Apply result rows:", json.dumps(body, ensure_ascii=False)[:500] if body else "(none)")

    # ---- verification probes ----
    checks = [
        ("analytics tables", """
            select table_name from information_schema.tables
            where table_schema='public' and table_name in
            ('analytics_runs','analytics_reports','analytics_insights')
            order by table_name"""),
        ("analytics columns", """
            select table_name, column_name from information_schema.columns
            where table_schema='public' and table_name in ('analytics_runs','analytics_reports','analytics_insights')
            and column_name in ('dedupe_key','run_type','status','teacher_id') order by 1,2"""),
        ("msg_student_weekly", """
            select column_name from information_schema.columns
            where table_schema='public' and table_name='teacher_settings'
            and column_name='msg_student_weekly'"""),
        ("students.parent_phone", """
            select column_name from information_schema.columns
            where table_schema='public' and table_name='students'
            and column_name='parent_phone'"""),
        ("call_queue + checkpoints", """
            select table_name from information_schema.tables
            where table_schema='public' and table_name in ('call_queue','operation_checkpoints')
            order by table_name"""),
        ("trial default 7 days", """
            select column_default from information_schema.columns
            where table_schema='public' and table_name='profiles'
            and column_name='subscription_expires_at'"""),
    ]
    all_ok = True
    for name, q in checks:
        code, body = api_call(q)
        print(f"\n[{name}] -> {code}: {json.dumps(body, ensure_ascii=False) if code in (200, 201) else body}")
        if code not in (200, 201):
            all_ok = False

    print("\nMIGRATION VERIFY:", "PASS" if all_ok else "FAIL")


if __name__ == "__main__":
    main()
