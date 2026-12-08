// Unit-test clearUiStateOnce / clearCrashDeepFlag with mocked storage globals.
const store = { ls: new Map(), ss: new Map() }
global.window = {
  localStorage: {
    get length() { return store.ls.size },
    key(i) { return [...store.ls.keys()][i] ?? null },
    getItem: (k) => store.ls.get(k) ?? null,
    setItem: (k, v) => store.ls.set(k, String(v)),
    removeItem: (k) => store.ls.delete(k),
  },
  sessionStorage: {
    getItem: (k) => store.ss.get(k) ?? null,
    setItem: (k, v) => store.ss.set(k, String(v)),
    removeItem: (k) => store.ss.delete(k),
  },
}

const { clearUiStateOnce, clearCrashDeepFlag } = await import('/home/z/my-project/frontend/src/lib/crashRecovery.js')

// seed: UI-state keys + user-data keys
const seed = {
  'nokhba_nav_state_de7fe6e0': '{"area":"session"}',
  'nokhba_message_queue_de7fe6e0': '{"items":[1]}',
  'nokhba_stage_state_v1_lesson9': '{"tab":"review"}',
  'nokhba_report_draft_v1_lesson9': '{"note":"x"}',
  'nokhba_exam_draft_v1_lesson9': '{}',
  'nokhba_oe_tok123': '{}',
  'theme': 'dark',                       // KEEP (pref)
  'alnukhba_offline_queue': '[]',        // KEEP (pending user writes!)
  'qr_token_cache_s1': 'tok',            // KEEP (portal cache)
  'students_points_cache': '[]',         // KEEP (random user-data-looking key)
}
for (const [k, v] of Object.entries(seed)) window.localStorage.setItem(k, v)

const r1 = clearUiStateOnce()
const kept = { ...Object.fromEntries([...store.ls]) }
console.log('first call cleared:', r1)
console.log('UI keys left:', [...store.ls.keys()].filter(k => k.startsWith('nokhba_')).length)
console.log('offline queue kept:', 'alnukhba_offline_queue' in kept)
console.log('theme kept:', 'theme' in kept)
const r2 = clearUiStateOnce()
console.log('second call (spent):', r2)
clearCrashDeepFlag()
const r3 = clearUiStateOnce()
console.log('after flag cleared, third call:', r3)
const ok = r1 === true && r2 === false && r3 === true
  && !('nokhba_nav_state_de7fe6e0' in kept)
  && 'alnukhba_offline_queue' in kept && 'theme' in kept && 'qr_token_cache_s1' in kept
console.log(ok ? 'ALL PASS' : 'FAIL')
process.exit(ok ? 0 : 1)
