/* ═══════════════════════════════════════════════════════════════════════════
   CRASH RECOVERY — «إعادة المحاولة» can never trap the user in a crash loop.

   The failure shape this fixes (crash NK-MXEJFNCR, 2026-12): a render crash
   caused by PERSISTED app-owned UI state. The shell restores nav state, the
   send-queue mirror, per-lesson stage/tab state and report/exam drafts from
   localStorage at every boot. If one of those blobs poisons the render, a
   plain «reload» boots straight back into the SAME state → SAME crash → the
   recovery card loops forever and the app looks dead («الصفحة بتتقفل»).

   Contract:
   - The FIRST «إعادة المحاولة» after a crash wipes ONLY app-owned UI/restore
     keys (the six prefixes below) and reloads. User data (students, points,
     attendance, the offline write queue, QR token cache) is NEVER touched —
     all of it lives in the database, not in these keys.
   - A sessionStorage guard makes it strictly one-time per tab; the flag is
     cleared on the next CLEAN boot (BootSignal), so a later crash of a
     different kind gets its own deep retry.
   - Blocked storage: nothing could be persisted in the first place, so there
     is no poisoned state to clear — plain reload is correct there.
   ═══════════════════════════════════════════════════════════════════════════ */

const DEEP_RETRY_KEY = 'nk_crash_deep_retry'

/* App-owned, boot-restored UI state — safe to wipe on a deep retry. */
const UI_STATE_PREFIXES = [
  'nokhba_nav_state_',      // restored area/session/exam (UIContext)
  'nokhba_message_queue_',  // send-queue mirror (UIContext)
  'nokhba_stage_state_v1_', // per-lesson stage/tab state
  'nokhba_report_draft_v1_',// report autosave drafts
  'nokhba_exam_draft_v1_',  // exam score drafts
  'nokhba_oe_',             // online-exam in-progress (portal)
]

function storageAvailable() {
  try { window.sessionStorage.setItem('__nk_probe', '1'); window.sessionStorage.removeItem('__nk_probe'); return true } catch { return false }
}

/**
 * Wipe app-owned UI state if (and only if) the deep retry has not been spent
 * in this tab. Returns true when a wipe happened (caller reloads), false when
 * the caller should just reload plainly.
 */
export function clearUiStateOnce() {
  if (!storageAvailable()) return false // nothing could persist → nothing to clear
  let spent = false
  try { spent = !!window.sessionStorage.getItem(DEEP_RETRY_KEY) } catch { return false }
  if (spent) return false
  try {
    window.sessionStorage.setItem(DEEP_RETRY_KEY, '1')
    const doomed = []
    for (let i = 0; i < window.localStorage.length; i++) {
      const k = window.localStorage.key(i)
      if (k && UI_STATE_PREFIXES.some((p) => k.startsWith(p))) doomed.push(k)
    }
    doomed.forEach((k) => { try { window.localStorage.removeItem(k) } catch { /* ignore */ } })
  } catch { /* recovery must never throw */ }
  return true
}

/** Clear the once-guard on a CLEAN boot so future crashes get their own deep retry. */
export function clearCrashDeepFlag() {
  try { window.sessionStorage.removeItem(DEEP_RETRY_KEY) } catch { /* ignore */ }
}
