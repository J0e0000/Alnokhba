#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""Re-clone the Alnokhba repo into /home/z/my-project/alnokhba using the
authenticated URL stored in the outer repo's git config. Credentials are
NEVER printed — output is fully redacted."""
import configparser, re, subprocess, sys, pathlib

cp = configparser.ConfigParser()
cp.read('/home/z/my-project/.git/config')
url = None
for sec in cp.sections():
    if sec.startswith('remote ') and cp[sec].get('url', '').startswith('https://') and '@' in cp[sec]['url']:
        url = cp[sec]['url']
        break
if not url:
    sys.exit('ERROR: no authenticated remote found')

target = '/home/z/my-project/alnokhba'
# the dir exists but is empty — clone into it via clone+checkout pattern
if pathlib.Path(target, '.git').exists():
    sys.exit('target already has .git — refusing to clobber')

r = subprocess.run(['git', 'clone', '--no-checkout', url, target], capture_output=True, text=True, timeout=180)
def redact(s):
    return re.sub(r'(https?://)[^@\s/]+@', r'\1***@', s)
print(redact(r.stdout) or '(clone: no stdout)')
print(redact(r.stderr) or '(clone: no stderr)', file=sys.stderr)
if r.returncode:
    sys.exit(r.returncode)

r2 = subprocess.run(['git', '-C', target, 'checkout', 'main'], capture_output=True, text=True, timeout=180)
print(redact(r2.stdout) or '(checkout: no stdout)')
print(redact(r2.stderr) or '(checkout: no stderr)', file=sys.stderr)
r3 = subprocess.run(['git', '-C', target, 'log', '--oneline', '-3'], capture_output=True, text=True)
print(r3.stdout)
sys.exit(r2.returncode)
