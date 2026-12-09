#!/usr/bin/env python3
"""Part 6 — dark mode fix: the .nka system (desktop rail, mobile top bar +
bottom nav, المزيد sheet, tables, skeletons) shipped light-only: all
--nka-* tokens were defined in :root with light values and never redefined
under html.dark, so dark mode recolored the app content but left the rail
white (user screenshot). Fix: a token-override block under html.dark that
mirrors index.css's dark palette (#12213C surfaces / #e9eef8 ink / gold
stays C9A24B) + dark variants for the four hard-coded light spots
(topbar gradient, table hover, skeleton, المزيد sheet inline #fff)."""

P = 'src/admin/admin.css'
s = open(P, encoding='utf-8').read()
miss = []

def rep(old, new):
    global s
    if old not in s:
        miss.append(old[:60]); return
    s = s.replace(old, new, 1)

rep("""  --nka-chip-text: #F3DDB0;
  --nka-session-shadow: 0 10px 24px rgba(20, 45, 98, .16);
}""",
    """  --nka-chip-text: #F3DDB0;
  --nka-session-shadow: 0 10px 24px rgba(20, 45, 98, .16);
}

/* ── Part 6 — dark mode ────────────────────────────────────────────────────
   The .nka system shipped light-only; with html.dark on (ThemeContext →
   index.css tokens) the rail/topbar/bottom-nav kept white surfaces next to
   a dark app. These token overrides recolor the whole system — every rule
   consumes var(), so no component rules change. Palette mirrors index.css
   html.dark (#12213C surfaces / #e9eef8 ink; gold stays C9A24B — 7.25:1).
   --nka-cream stays light ON PURPOSE: it backs the navy logo-mark tile. */
html.dark {
  --nka-navy: #24406E;
  --nka-navy-deep: #12213C;
  --nka-ink: #e9eef8;
  --nka-muted: #aab6cd;
  --nka-faint: #7f8db0;
  --nka-gold: #C9A24B;
  --nka-gold-ink: #E3C379;
  --nka-gold-soft: rgba(201, 162, 75, 0.13);
  --nka-card: #12213C;
  --nka-line: #2C3B58;
  --nka-line-soft: #22304C;
  --nka-notice-bg: rgba(201, 162, 75, 0.12);
  --nka-notice-line: rgba(201, 162, 75, 0.35);
  --nka-notice-text: #E3C379;
  --nka-ok: #4CC49A;
  --nka-ok-bg: rgba(15, 127, 95, 0.22);
  --nka-warn: #E5B45C;
  --nka-warn-bg: rgba(138, 90, 16, 0.22);
  --nka-danger: #F08A96;
  --nka-danger-bg: rgba(168, 50, 63, 0.24);
  --nka-soon: #9FB4DD;
  --nka-soon-bg: rgba(59, 79, 122, 0.35);
  --nka-session-shadow: 0 10px 24px rgba(2, 6, 16, 0.5);
}
html.dark .nka-topbar { background: linear-gradient(#12213C 72%, rgba(18, 33, 60, 0)); }
html.dark .nka-table tbody tr:hover { background: rgba(201, 162, 75, 0.08); }
html.dark .nka-skel { background: #22304C; }""")

# AppShell: المزيد sheet hard-coded white → token (follows dark automatically)
A = 'src/shell/AppShell.jsx'
a = open(A, encoding='utf-8').read()
if "style={{ background: '#fff', borderRadius: '18px 18px 0 0'" in a:
    a = a.replace("style={{ background: '#fff', borderRadius: '18px 18px 0 0'",
                  "style={{ background: 'var(--nka-card)', borderRadius: '18px 18px 0 0'", 1)
    print('more-sheet → var(--nka-card)')
else:
    miss.append('AppShell more sheet #fff')

open(P, 'w', encoding='utf-8').write(s)
open(A, 'w', encoding='utf-8').write(a)
print(('OK' if not miss else 'MISSES: ' + ' ; '.join(miss)), 'dark tokens applied')
