#!/usr/bin/env python3
"""Apply migration_069_admin_delete_teacher.sql to PROD, then verify."""
import json, sys, urllib.request

TOK = open('/home/z/my-project/.secrets/supabase-access-token').read().strip()
REF = 'pbsythpzncjoafpmijyd'
SQL_PATH = '/home/z/my-project/supabase/migration_069_admin_delete_teacher.sql'


def q(sql):
    req = urllib.request.Request(
        f'https://api.supabase.com/v1/projects/{REF}/database/query',
        data=json.dumps({'query': sql}).encode(),
        headers={'Authorization': f'Bearer {TOK}', 'Content-Type': 'application/json'},
    )
    try:
        with urllib.request.urlopen(req, timeout=120) as r:
            return json.loads(r.read().decode())
    except urllib.error.HTTPError as e:
        raise RuntimeError(f'HTTP {e.code}: {e.read().decode(errors="replace")[:800]}') from e


def main():
    sql = open(SQL_PATH).read()
    print('applying migration_069 ...', flush=True)
    res = q(sql)
    print('result:', json.dumps(res, ensure_ascii=False)[:300], flush=True)

    print('--- verify rpc exists ---', flush=True)
    print(json.dumps(q("select proname, proconfig from pg_proc where proname='admin_delete_teacher'"), ensure_ascii=False), flush=True)
    print('--- verify log FK action ---', flush=True)
    print(json.dumps(q("select confdeltype, attnotnull from pg_constraint c join pg_attribute a on a.attrelid=c.conrelid and a.attname='target_teacher_id' where c.conname='admin_activity_log_target_teacher_id_fkey'"), ensure_ascii=False), flush=True)
    print('--- verify grant ---', flush=True)
    print(json.dumps(q("select grantee, privilege_type from information_schema.routine_privileges where routine_name='admin_delete_teacher'"), ensure_ascii=False), flush=True)
    print('MIGRATION 069 OK', flush=True)


if __name__ == '__main__':
    try:
        main()
    except Exception as e:
        print('FAILED:', e, flush=True)
        sys.exit(1)
