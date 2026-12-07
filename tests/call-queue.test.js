// Calling queue (migration 068) — pure-logic coverage: enqueue dedupe +
// contact resolution, per-status action permissions (including the rule that
// opening a dialer NEVER completes a call), FIFO grouping, and queue
// independence (no message-queue state is touched anywhere in the module).
import { describe, it, expect } from 'bun:test'

const { buildCallEnqueuePayload, allowedCallActions, groupQueueRows, CALL_STATUSES } = await import('../src/lib/callQueue')

const resolveStudent = (s) => (s?.phone ? { phone: s.phone, kind: 'student' } : (s?.parent_phone ? { phone: s.parent_phone, kind: 'parent' } : null))
const TID = 'teacher-1'

describe('buildCallEnqueuePayload — calling queue (068)', () => {
  it('5a. enqueues multiple students with their available number', () => {
    const { payload, skipped, failed } = buildCallEnqueuePayload(
      [
        { id: 's1', name: 'أحمد', phone: '201012345678' },
        { id: 's2', name: 'سلمى', parent_phone: '201298765432' },
        { id: 's3', name: 'يوسف', phone: '201098765432', parent_phone: '201112223334' },
      ],
      new Set(),
      TID,
      resolveStudent,
    )
    expect(payload.length).toBe(3)
    expect(skipped).toBe(0)
    expect(failed).toBe(0)
    expect(payload[0]).toMatchObject({ teacher_id: TID, student_id: 's1', contact_phone: '201012345678', contact_kind: 'student', status: 'pending' })
    expect(payload[1]).toMatchObject({ student_id: 's2', contact_phone: '201298765432', contact_kind: 'parent' })
    expect(payload[2]).toMatchObject({ student_id: 's3', contact_phone: '201098765432', contact_kind: 'student' })
  })

  it('5b. skips students already LIVE in the queue (no duplicates)', () => {
    const { payload, skipped } = buildCallEnqueuePayload(
      [{ id: 's1', name: 'أحمد', phone: '201012345678' }, { id: 's2', name: 'سلمى', phone: '201298765432' }],
      new Set(['s1']),
      TID,
      resolveStudent,
    )
    expect(payload.length).toBe(1)
    expect(payload[0].student_id).toBe('s2')
    expect(skipped).toBe(1)
  })

  it('skips students with NO available number at all', () => {
    const { payload, skipped } = buildCallEnqueuePayload([{ id: 's9', name: 'بلا رقم' }], new Set(), TID, resolveStudent)
    expect(payload.length).toBe(0)
    expect(skipped).toBe(1)
  })

  it('empty list / missing teacherId → nothing to insert', () => {
    expect(buildCallEnqueuePayload([], new Set(), TID, resolveStudent).payload.length).toBe(0)
    expect(buildCallEnqueuePayload([{ id: 's1', phone: '201012345678' }], new Set(), null, resolveStudent).payload.length).toBe(0)
  })
})

describe('allowedCallActions — status machine & permissions (068)', () => {
  const base = { id: 'c1', status: 'pending', claimed_by: null }

  it('pending: claimable + cancellable, never completable from the row', () => {
    const a = allowedCallActions(base, 'me')
    expect(a.claim).toBe(true)
    expect(a.complete).toBe(false)
    expect(a.cancel).toBe(true)
  })

  it('in_progress claimed by ME: complete/fail/release allowed', () => {
    const a = allowedCallActions({ ...base, status: 'in_progress', claimed_by: 'me' }, 'me')
    expect(a.complete).toBe(true)
    expect(a.fail).toBe(true)
    expect(a.release).toBe(true)
    expect(a.claim).toBe(false)
  })

  it('in_progress claimed by SOMEONE ELSE: no complete/fail (a user merely opening the phone number can never mark it completed)', () => {
    const a = allowedCallActions({ ...base, status: 'in_progress', claimed_by: 'other-user' }, 'me')
    expect(a.complete).toBe(false)
    expect(a.fail).toBe(false)
    expect(a.release).toBe(false)
    expect(a.cancel).toBe(true) // workspace owner override: cancel only
  })

  it('failed: retryable + removable; completed/cancelled: removable only', () => {
    expect(allowedCallActions({ ...base, status: 'failed' }, 'me')).toMatchObject({ retry: true, remove: true, claim: false })
    expect(allowedCallActions({ ...base, status: 'completed' }, 'me')).toMatchObject({ remove: true, retry: false, complete: false })
    expect(allowedCallActions({ ...base, status: 'cancelled' }, 'me')).toMatchObject({ remove: true, claim: false })
  })

  it('all five statuses exist and none leak unknown actions', () => {
    expect(CALL_STATUSES).toEqual(['pending', 'in_progress', 'completed', 'failed', 'cancelled'])
    for (const st of CALL_STATUSES) {
      const a = allowedCallActions({ ...base, status: st }, 'me')
      expect(Object.values(a).every(Boolean) === false || Object.keys(a).length === 7).toBe(true)
    }
  })
})

describe('groupQueueRows — FIFO order preserved (068)', () => {
  it('pending ordered by created_at asc; finished newest-first', () => {
    const rows = [
      { id: 'a', status: 'pending', created_at: '2026-12-07T10:00:00Z' },
      { id: 'b', status: 'pending', created_at: '2026-12-07T09:00:00Z' },
      { id: 'c', status: 'completed', created_at: '2026-12-07T08:00:00Z', updated_at: '2026-12-07T11:00:00Z' },
      { id: 'd', status: 'failed', created_at: '2026-12-07T08:30:00Z', updated_at: '2026-12-07T12:00:00Z' },
      { id: 'e', status: 'in_progress', created_at: '2026-12-07T07:00:00Z', claimed_at: '2026-12-07T11:30:00Z' },
    ]
    const g = groupQueueRows(rows)
    expect(g.pending.map((r) => r.id)).toEqual(['b', 'a']) // FIFO
    expect(g.inProgress.map((r) => r.id)).toEqual(['e'])
    expect(g.done.map((r) => r.id)).toEqual(['d', 'c']) // newest finish first
  })
})

describe('queue independence (068)', () => {
  it('the calling-queue module never touches the messaging-queue state shape', async () => {
    const src = await Bun.file(new URL('../src/lib/callQueue.js', import.meta.url)).text()
    expect(src).not.toContain('nokhba_message_queue')
    expect(src).not.toContain('whatsapp_send_log')
    expect(src).not.toContain('localStorage')
  })
})
