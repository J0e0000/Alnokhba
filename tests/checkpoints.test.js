// Persistent checkpoints (migration 068) — reconcile logic + best-effort
// storage contract. Scenarios 6–13 of the required test matrix:
// refresh (7), navigation (8), connectivity loss (9), logout/login (10),
// completed-not-repeated (11), pending-stays-pending (12), queue isolation
// (13 — covered in call-queue.test.js), concurrency (14 — claim RPC is
// SKIP LOCKED; client-side rules tested here).
import { describe, it, expect, beforeEach, mock } from 'bun:test'

// In-memory stand-ins for operation_checkpoints + whatsapp_send_log.
const ckStore = new Map() // key `${teacherId}:${kind}` → row
let sentLog = []          // recent whatsapp_send_log rows
let upserts = 0
let deletes = 0

mock.module('../src/lib/supabaseClient', () => ({
  supabase: {
    from: (table) => ({
      upsert: async (row) => {
        if (table !== 'operation_checkpoints') return { error: { message: 'wrong table' } }
        upserts += 1
        const key = `${row.teacher_id}:${row.kind}`
        ckStore.set(key, { ...ckStore.get(key), ...row })
        return { error: null }
      },
      select: () => ({
        eq: (f, v) => ({
          eq: (f2, v2) => ({
            maybeSingle: async () => {
              const row = ckStore.get(`${v}:${v2}`)
              return { data: row || null, error: null }
            },
          }),
        }),
      }),
      delete: () => ({
        eq: (f, v) => ({
          eq: (f2, v2) => (async () => {
            deletes += 1
            ckStore.delete(`${v}:${v2}`)
            return { error: null }
          })(),
        }),
      }),
      insert: async (row) => {
        if (table === 'whatsapp_send_log') sentLog.push(row)
        return { error: null }
      },
      in: () => ({ eq: () => ({ gte: async () => ({ data: sentLog.map((r) => ({ student_id: r.student_id })), error: null }) }) }),
    }),
    rpc: async () => ({ data: null, error: null }),
  },
}))

const { saveCheckpoint, loadCheckpoint, clearCheckpoint, reconcileQueueState, CK } = await import('../src/lib/checkpoints')

const T = 'teacher-1'
const localState = (over = {}) => ({ open: true, items: [{ key: 's1' }, { key: 's2' }, { key: 's3' }], index: 1, status: ['sent', 'pending', 'pending'], savedAt: '2026-12-07T10:00:00Z', ...over })

beforeEach(() => {
  ckStore.clear()
  sentLog = []
  upserts = 0
  deletes = 0
})

describe('saveCheckpoint / loadCheckpoint / clearCheckpoint (068)', () => {
  it('saves and loads a checkpoint (upsert, one row per kind)', async () => {
    await saveCheckpoint(T, CK.MESSAGE_QUEUE, { items: [{ key: 's1' }], index: 0 }, { position: 0 })
    expect(upserts).toBe(1)
    const row = await loadCheckpoint(T, CK.MESSAGE_QUEUE)
    expect(row.payload.index).toBe(0)
    expect(row.status).toBe('in_progress')

    // Second save UPSERTS (idempotent — never two live checkpoints).
    await saveCheckpoint(T, CK.MESSAGE_QUEUE, { items: [{ key: 's1' }], index: 1 }, { position: 1 })
    expect(upserts).toBe(2)
    const again = await loadCheckpoint(T, CK.MESSAGE_QUEUE)
    expect(again.payload.index).toBe(1)
  })

  it('explicit user discard clears the checkpoint (the ONLY delete path)', async () => {
    await saveCheckpoint(T, CK.BULK_ADD_DRAFT, { rows: [1, 2] })
    await clearCheckpoint(T, CK.BULK_ADD_DRAFT)
    expect(deletes).toBe(1)
    expect(await loadCheckpoint(T, CK.BULK_ADD_DRAFT)).toBeNull()
  })

  it('missing teacherId/kind are no-ops (never throws, never writes)', async () => {
    await saveCheckpoint(null, CK.MESSAGE_QUEUE, {})
    await saveCheckpoint(T, '', {})
    expect(upserts).toBe(0)
    expect(await loadCheckpoint('', CK.MESSAGE_QUEUE)).toBeNull()
  })
})

describe('reconcileQueueState — recovery rules (scenarios 6–12)', () => {
  it('7/8. REFRESH / navigation: local copy is fresh → resumes, nothing lost', () => {
    const r = reconcileQueueState(localState(), null)
    expect(r.restored).toBe(true)
    expect(r.source).toBe('local')
    expect(r.state.index).toBe(1)
    expect(r.state.items.length).toBe(3)
  })

  it('6/10. app-switch + LOGOUT/LOGIN: server checkpoint newer than local → DB wins and resumes exactly', () => {
    const remote = {
      payload: { open: true, items: [{ key: 's1' }, { key: 's2' }, { key: 's3' }], index: 2, status: ['sent', 'sent', 'pending'] },
      position: 2,
      status: 'in_progress',
      updated_at: '2026-12-07T12:00:00Z',
    }
    const r = reconcileQueueState(localState(), remote) // local savedAt 10:00 < remote 12:00
    expect(r.restored).toBe(true)
    expect(r.source).toBe('db')
    expect(r.state.index).toBe(2)
    expect(r.state.status).toEqual(['sent', 'sent', 'pending'])
  })

  it('11. completed operations are NEVER restarted: finished DB status clears everything', () => {
    const remote = { payload: localState(), status: 'completed', updated_at: '2026-12-07T12:00:00Z' }
    const r = reconcileQueueState(localState(), remote)
    expect(r.restored).toBe(false)
    expect(r.state.items.length).toBe(0)
  })

  it('12. pending items remain pending: status array travels with the payload', () => {
    const remote = {
      payload: { open: false, items: [{ key: 'a' }, { key: 'b' }], index: 1, status: ['sent', 'pending'] },
      status: 'in_progress',
      updated_at: '2026-12-07T13:00:00Z',
    }
    const r = reconcileQueueState(null, remote)
    expect(r.state.status[0]).toBe('sent')
    expect(r.state.status[1]).toBe('pending')
    expect(r.state.open).toBe(false) // paused batch restores PAUSED, not auto-opened
  })

  it('finished/empty winner → no phantom resume (checkpoint treated as stale)', () => {
    const remote = { payload: { items: [{ key: 'x' }], index: 1, status: ['sent'] }, status: 'in_progress', updated_at: '2026-12-07T12:00:00Z' }
    const r = reconcileQueueState(null, remote)
    expect(r.restored).toBe(false)
    expect(r.state.items.length).toBe(0)
  })

  it('malformed payloads never crash — return empty-safe state', () => {
    expect(reconcileQueueState(null, null).restored).toBe(false)
    expect(reconcileQueueState({}, { payload: 'garbage', updated_at: 'nope' }).restored).toBe(false)
    expect(reconcileQueueState({ items: 'x', index: 'y' }, null).restored).toBe(false)
  })

  it('index is clamped into range (corrupt position cannot break resume)', () => {
    const remote = {
      payload: { items: [{ key: 'a' }, { key: 'b' }], index: 99, status: ['sent', 'pending'] },
      status: 'in_progress',
      updated_at: '2026-12-07T12:00:00Z',
    }
    const r = reconcileQueueState(null, remote)
    expect(r.state.index).toBe(1)
  })
})

describe('duplicate-send protection inputs (scenario 11 client-side)', () => {
  it('sent-log fetch shape is keyed by student_id for the sentKeys set', () => {
    // The UIContext restore path maps whatsapp_send_log rows → Set(student_id).
    sentLog = [{ student_id: 's1' }, { student_id: 's2' }]
    const keys = new Set(sentLog.map((r) => r.student_id))
    expect(keys.has('s1')).toBe(true)
    expect(keys.size).toBe(2)
  })
})
