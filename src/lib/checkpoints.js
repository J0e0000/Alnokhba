import { supabase } from './supabaseClient'

// ═══════════════════════════════════════════════════════════════════════════
// PERSISTENT CHECKPOINTS (migration 068, operation_checkpoints) — server-side
// save points for long-running flows so refresh / navigation / app-switch /
// temporary disconnects / logout NEVER destroy progress. Every call here is
// BEST-EFFORT: a missing table (migration not applied yet) or an offline
// state fails silently and the UI keeps working exactly as before — the same
// contract as whatsapp_send_log (migration 043).
//
// Contract rules (spec):
//  • Completed operations are never restarted (status flips to 'completed').
//  • Logging out or session expiry does NOT delete checkpoints — the user
//    must re-authenticate to SEE them again, that is all.
//  • Only an explicit user cancel (discard) clears a checkpoint.
//  • Reconcile happens against the live DB state on resume (see
//    reconcileQueueState — pure, unit-tested in tests/checkpoints.test.js).
// ═══════════════════════════════════════════════════════════════════════════

export const CK = {
  MESSAGE_QUEUE: 'message_queue',
  BULK_ADD_DRAFT: 'bulk_add_draft',
  CALL_QUEUE: 'call_queue',
}

/** Upsert the single live checkpoint for (teacherId, kind). Fire-and-forget safe. */
export async function saveCheckpoint(teacherId, kind, payload, { position = 0, status = 'in_progress' } = {}) {
  if (!teacherId || !kind) return
  try {
    const { error } = await supabase.from('operation_checkpoints').upsert(
      {
        teacher_id: teacherId,
        kind,
        payload: payload || {},
        position: position | 0,
        status,
        updated_at: new Date().toISOString(),
      },
      { onConflict: 'teacher_id,kind' },
    )
    if (error) console.warn('checkpoint save skipped:', error.message)
  } catch { /* offline / table not migrated yet — never block the flow */ }
}

/** Load the live checkpoint for (teacherId, kind), or null. */
export async function loadCheckpoint(teacherId, kind) {
  if (!teacherId || !kind) return null
  try {
    const { data, error } = await supabase.from('operation_checkpoints')
      .select('payload, position, status, updated_at')
      .eq('teacher_id', teacherId)
      .eq('kind', kind)
      .maybeSingle()
    if (error || !data) return null
    return data
  } catch { return null }
}

/** Delete the checkpoint — ONLY on explicit user discard or natural finish. */
export async function clearCheckpoint(teacherId, kind) {
  if (!teacherId || !kind) return
  try {
    await supabase.from('operation_checkpoints')
      .delete()
      .eq('teacher_id', teacherId)
      .eq('kind', kind)
  } catch { /* ignore */ }
}

/**
 * Reconcile the persisted message-queue state (pure — no I/O).
 * @param {{open?: boolean, items?: any[], index?: number, status?: string[], savedAt?: string}|null} local
 *   what localStorage still holds (this device only)
 * @param {{payload?: object, position?: number, status?: string, updated_at?: string}|null} remote
 *   what the server checkpoint holds (cross-device truth)
 * @returns {{ state: {open,items,index,status}, restored: boolean, source: 'db'|'local'|null }}
 *
 * Rules:
 *  1. remote marked 'completed' → nothing to resume (finished elsewhere).
 *  2. the NEWER save wins (remote.updated_at vs local.savedAt).
 *  3. a winner with an in-range index restores; a finished/empty winner
 *     clears everything (no phantom resumes).
 *  4. never restart completed items — status[] travels with the payload.
 */
export function reconcileQueueState(local, remote) {
  const EMPTY = { open: false, items: [], index: 0, status: [] }
  if (!remote && !local) return { state: EMPTY, restored: false, source: null }
  if (remote && remote.status === 'completed') return { state: EMPTY, restored: false, source: null }

  const localTime = local?.savedAt ? new Date(local.savedAt).getTime() : 0
  const remoteTime = remote?.updated_at ? new Date(remote.updated_at).getTime() : 0

  if (remote && (!remoteTime || remoteTime >= localTime)) {
    const payload = remote.payload || {}
    const items = Array.isArray(payload.items) ? payload.items : []
    let idx = payload.index | 0
    // A corrupt/out-of-range pointer clamps to the first UNPROCESSED item —
    // resume from the safest position instead of discarding a live batch.
    // A batch with nothing left pending is genuinely finished → no phantom
    // resume (never restart completed operations).
    if (items.length && idx >= items.length) {
      const st = Array.isArray(payload.status) ? payload.status : []
      const firstPending = st.findIndex((s) => !s || s === 'pending')
      if (firstPending >= 0 && firstPending < items.length) idx = firstPending
    }
    if (items.length && idx < items.length && idx >= 0) {
      return {
        state: {
          open: payload.open === true,
          items,
          index: Math.min(Math.max(0, idx), items.length - 1),
          status: Array.isArray(payload.status) && payload.status.length === items.length
            ? payload.status
            : items.map(() => 'pending'),
        },
        restored: true,
        source: 'db',
      }
    }
    // DB checkpoint exists but is finished/empty → stale, nothing to resume.
    return { state: EMPTY, restored: false, source: null }
  }
  if (local && Array.isArray(local.items) && local.items.length && (local.index | 0) < local.items.length) {
    return {
      state: {
        open: local.open === true,
        items: local.items,
        index: Math.min(Math.max(0, local.index | 0), local.items.length - 1),
        status: Array.isArray(local.status) && local.status.length === local.items.length
          ? local.status
          : local.items.map(() => 'pending'),
      },
      restored: true,
      source: 'local',
    }
  }
  return { state: EMPTY, restored: false, source: null }
}
