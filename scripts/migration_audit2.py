#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""Audit round 2 — probe core-table columns + inspect 401/400 bodies."""
import json, urllib.request, urllib.error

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

# columns whose table lives outside migration-created set (core schema.sql tables)
COLS = [
    # (table, column, source)
    ('students', 'code', 'm002'),
    ('students', 'group_name', 'm002'),
    ('students', 'warnings', 'm002'),
    ('students', 'hw_status', 'm002'),
    ('students', 'extra_groups', 'm064'),
    ('students', 'archived', 'm053'),
    ('students', 'archived_at', 'm053'),
    ('students', 'archived_reason', 'm053'),
    ('students', 'auto_archive_marker', 'm053'),
    ('students', 'parent_phone', 'm068'),
    ('students', 'parent_contacts', 'm068?'),
    ('students', 'contact_preference', 'm068?'),
    ('profiles', 'is_admin', 'm002'),
    ('profiles', 'is_verified', 'm012'),
    ('profiles', 'phone', 'm012'),
    ('profiles', 'account_type', 'm022'),
    ('attendance_records', 'homework_status', 'm039'),
    ('attendance_records', 'attendance_date', 'm039'),
    ('attendance_records', 'lesson_session_id', 'm039'),
    ('attendance_records', 'homework_grade', 'm055'),
    ('lesson_sessions', 'extra_dates', 'm065'),
    ('admin_teams', 'color', 'm036'),
    ('admin_teams', 'status', 'm036'),
    ('admin_teams', 'created_by', 'm036'),
    ('admin_teams', 'description', 'm036'),
    ('admin_teams', 'updated_at', 'm036'),
    ('admin_teams', 'logo_url', 'm036'),
    ('admin_team_members', 'added_by', 'm036'),
    ('teacher_settings', 'msg_student_weekly', 'm047'),
]

print('── core-table column probes ──')
for t, c, src in COLS:
    code, body = rest(f'/rest/v1/{t}?select={c}&limit=0')
    ok = code == 200
    print(f'{"OK " if ok else "!! "} {t}.{c:<22} -> {code}  [{src}]' + ('' if ok else '  ' + body[:120].replace('\n', ' ')))

print('\n── ambiguous table bodies (401/400) ──')
for t in ['edge_rate_limits', 'admin_email_config']:
    code, body = rest(f'/rest/v1/{t}?select=*&limit=0')
    print(f'{t} -> {code}: {body[:300]}')

print('\n── table existence of m036/m044/m068 tables ──')
for t in ['admin_teams', 'admin_team_members', 'analytics_reports', 'analytics_runs',
          'analytics_insights', 'call_queue', 'operation_checkpoints', 'lesson_sessions']:
    code, body = rest(f'/rest/v1/{t}?select=*&limit=0')
    print(f'{t} -> {code} {"" if code == 200 else body[:150]}')
