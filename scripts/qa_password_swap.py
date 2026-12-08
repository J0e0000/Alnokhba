#!/usr/bin/env python3
"""Temporarily swap the QA test account password via Supabase Management API.
Actions: save | swap | restore | verify.
The ORIGINAL hash lives ONLY in /tmp/nokhba_qa/ (never in the repo).
The PAT comes from env SUPABASE_PAT — never written into any repo file."""
import json, os, sys, urllib.request

REF = 'pbsythpzncjoafpmijyd'
PAT = os.environ.get('SUPABASE_PAT')
if not PAT:
    print('SUPABASE_PAT env missing')
    sys.exit(1)
EMAIL = 'joestudios99@gmail.com'
DIR = '/tmp/nokhba_qa'
ORIG = f'{DIR}/orig_hash.json'
TEST_PW = 'NokhbaQA-2026-tmp!'


def sql(query):
    req = urllib.request.Request(
        f'https://api.supabase.com/v1/projects/{REF}/database/query',
        data=json.dumps({'query': query}).encode(),
        headers={'Authorization': f'Bearer {PAT}', 'Content-Type': 'application/json'},
        method='POST')
    with urllib.request.urlopen(req, timeout=30) as r:
        return json.loads(r.read().decode())


def tail(h):
    return (h or '')[-8:]


os.makedirs(DIR, exist_ok=True)
action = sys.argv[1]

if action == 'save':
    rows = sql(f"SELECT id, email, encrypted_password FROM auth.users WHERE email = '{EMAIL}'")
    if not rows:
        print('USER NOT FOUND')
        sys.exit(1)
    u = rows[0]
    json.dump({'id': u['id'], 'email': u['email'], 'encrypted_password': u['encrypted_password']}, open(ORIG, 'w'))
    print('saved. id=', str(u['id'])[:8], '| hash len', len(u['encrypted_password']), '| tail', tail(u['encrypted_password']))

elif action == 'swap':
    import bcrypt
    h = bcrypt.hashpw(TEST_PW.encode(), bcrypt.gensalt(10)).decode()
    rows = sql(f"UPDATE auth.users SET encrypted_password = '{h}' WHERE email = '{EMAIL}' RETURNING id")
    print('swapped rows:', len(rows))

elif action == 'restore':
    d = json.load(open(ORIG))
    rows = sql(f"UPDATE auth.users SET encrypted_password = '{d['encrypted_password']}' WHERE email = '{EMAIL}' RETURNING id")
    print('restored rows:', len(rows))

elif action == 'verify':
    rows = sql(f"SELECT encrypted_password FROM auth.users WHERE email = '{EMAIL}'")
    d = json.load(open(ORIG))
    cur = rows[0]['encrypted_password']
    print('match-original:', cur == d['encrypted_password'], '| cur tail', tail(cur))

else:
    print('unknown action')
    sys.exit(1)
