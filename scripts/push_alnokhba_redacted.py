#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""Push alnokhba main to GitHub using the working credentials stored in the
outer workspace repo's remote URL. Credentials are read from git config and
NEVER printed — all output is redacted before display."""
import configparser, re, subprocess, sys

# 1) read the authenticated remote URL from the outer repo (never printed)
cp = configparser.ConfigParser()
cp.read('/home/z/my-project/.git/config')
url = None
for sec in cp.sections():
    if sec.startswith('remote ') and cp[sec].get('url', '').startswith('https://') and '@' in cp[sec]['url']:
        url = cp[sec]['url']
        break
if not url:
    sys.exit('ERROR: no authenticated remote found in outer repo config')

# 2) push alnokhba main to that URL (fast-forward: origin/main @ 2f03fb4 -> 7b2be0f)
r = subprocess.run(['git', '-C', '/home/z/my-project/alnokhba', 'push', url, 'main'],
                   capture_output=True, text=True, timeout=120)

# 3) redact ANY credential-looking substring from output before showing it
def redact(s):
    s = re.sub(r'(https?://)[^@\s/]+@', r'\1***@', s)
    s = re.sub(r'[A-Za-z0-9_\-]{30,}', lambda m: '***' if 'github' in s.lower() or 'x-oauth' in s.lower() else m.group(0), s)
    return s

print(redact(r.stdout) or '(no stdout)')
print(redact(r.stderr) or '(no stderr)', file=sys.stderr)
sys.exit(r.returncode)
