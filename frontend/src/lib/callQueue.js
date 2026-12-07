// ═══════════════════════════════════════════════════════════════════════════
// CALLING QUEUE client logic (migration 068) — dedicated queue, independent
// from the WhatsApp messaging queue. The queue's state lives SERVER-SIDE
// (call_queue table), so refresh / navigation / app-switch / logout never
// lose it. Atomic claim is done by the claim_next_call RPC
// (FOR UPDATE SKIP LOCKED) so two team members can never process the same
// call simultaneously. A call is marked completed ONLY by the explicit
// «تم الاتصال» action — opening the dialer never auto-completes anything.
//
// Pure functions here are unit-tested in tests/call-queue.test.js (bun).
// ═══════════════════════════════════════════════════════════════════════════

export const CALL_STATUSES = ['pending', 'in_progress', 'completed', 'failed', 'cancelled']

/**
 * Build the insert payload for a batch enqueue — pure so tests can cover the
 * dedupe + contact-resolution rules without a database.
 * @param {Array<{id: string, name?: string}>} studentList
 * @param {Set<string>} liveStudentIds student_ids already pending/in_progress
 * @param {string} teacherId workspace owner id (effectiveTeacherId)
 * @param {(s: object) => { phone: string, kind: 'student'|'parent' }|null} resolveContact
 * @param {string} [note]
 * @returns {{ payload: object[], skipped: number, failed: number }}
 */
export function buildCallEnqueuePayload(studentList, liveStudentIds, teacherId, resolveContact, note = null) {
  const list = (studentList || []).filter(Boolean)
  if (!teacherId || !list.length) return { payload: [], skipped: list ? list.length : 0, failed: 0 }
  const live = liveStudentIds instanceof Set ? liveStudentIds : new Set(liveStudentIds || [])
  const payload = []
  let skipped = 0
  for (const s of list) {
    // Duplicate rule: one LIVE row per student (DB enforces again via the
    // partial unique index — this pre-check just gives exact counts).
    if (live.has(s.id)) { skipped += 1; continue }
    const contact = resolveContact(s)
    if (!contact) { skipped += 1; continue }
    payload.push({
      teacher_id: teacherId,
      student_id: s.id,
      contact_name: s.name || '',
      contact_phone: contact.phone,
      contact_kind: contact.kind,
      note: note || null,
      status: 'pending',
    })
  }
  return { payload, skipped, failed: 0 }
}

/**
 * Which actions the current user may take on a queue row — pure.
 * Returns an object of booleans the UI maps to buttons.
 */
export function allowedCallActions(row, myUserId) {
  if (!row) return { claim: false, complete: false, fail: false, cancel: false, release: false, retry: false, remove: false }
  const mine = !myUserId || row.claimed_by === myUserId
  switch (row.status) {
    case 'pending':
      return { claim: true, complete: false, fail: false, cancel: true, release: false, retry: false, remove: false }
    case 'in_progress':
      // In-progress rows are processed by whoever claimed them; workspace
      // members can still cancel (owner override) but never complete for
      // someone else — that would fake a call that did not happen.
      return { claim: false, complete: mine, fail: mine, cancel: true, release: mine, retry: false, remove: false }
    case 'failed':
      return { claim: false, complete: false, fail: false, cancel: false, release: false, retry: true, remove: true }
    case 'completed':
    case 'cancelled':
      return { claim: false, complete: false, fail: false, cancel: false, release: false, retry: false, remove: true }
    default:
      return { claim: false, complete: false, fail: false, cancel: false, release: false, retry: false, remove: false }
  }
}

/**
 * Group rows for display: live FIFO first (pending then in_progress), then
 * finished rows newest-first. Pure.
 */
export function groupQueueRows(rows) {
  const list = Array.isArray(rows) ? rows.filter(Boolean) : []
  const pending = list.filter((r) => r.status === 'pending').sort(byCreated)
  const inProgress = list.filter((r) => r.status === 'in_progress').sort(byClaimed)
  const done = list
    .filter((r) => ['completed', 'failed', 'cancelled'].includes(r.status))
    .sort((a, b) => ts(b.updated_at) - ts(a.updated_at))
  return { pending, inProgress, done }
}

const byCreated = (a, b) => ts(a.created_at) - ts(b.created_at)
const byClaimed = (a, b) => ts(a.claimed_at) - ts(b.claimed_at)
const ts = (v) => (v ? new Date(v).getTime() : 0)
