// Flexible student & guardian phone numbers (migration 068) — scenarios 1–4
// of the required test matrix, plus validation edge cases. Pure functions
// from lib/helpers (no DB involved).
import { describe, it, expect } from 'bun:test'

const {
  resolveContactPhone,
  hasAnyContact,
  validateContactPair,
  normalizeEgyptianPhone,
  contactKindLabel,
} = await import('../src/lib/helpers')

describe('resolveContactPhone — flexible contacts (068)', () => {
  it('1. student with ONLY a student phone → uses the student number', () => {
    const r = resolveContactPhone({ phone: '01012345678', parent_phone: null })
    expect(r).toEqual({ phone: '201012345678', kind: 'student' })
  })

  it('2. student with ONLY a guardian phone → uses the guardian number', () => {
    const r = resolveContactPhone({ phone: null, parent_phone: '01298765432' })
    expect(r).toEqual({ phone: '201298765432', kind: 'parent' })
  })

  it('3. student with BOTH numbers → student phone wins by default', () => {
    const r = resolveContactPhone({ phone: '01012345678', parent_phone: '01298765432' })
    expect(r).toEqual({ phone: '201012345678', kind: 'student' })
    // preferred='parent' flips the priority (e.g. guardian-managed student)
    const p = resolveContactPhone({ phone: '01012345678', parent_phone: '01298765432' }, 'parent')
    expect(p).toEqual({ phone: '201298765432', kind: 'parent' })
  })

  it('4. student with NEITHER number → null (save is rejected upstream)', () => {
    expect(resolveContactPhone({ phone: '', parent_phone: null })).toBeNull()
    expect(resolveContactPhone({})).toBeNull()
    expect(resolveContactPhone(null)).toBeNull()
    expect(hasAnyContact({ phone: '', parent_phone: '' })).toBe(false)
  })

  it('formats dirty input: spaces, +, 00 prefix, Arabic digits', () => {
    expect(resolveContactPhone({ phone: '+20 10 1234 5678' })?.phone).toBe('201012345678')
    expect(resolveContactPhone({ phone: '٠١٠١٢٣٤٥٦٧٨' })?.phone).toBe('201012345678')
    expect(resolveContactPhone({ parent_phone: '00201012345678' })?.phone).toBe('201012345678')
    expect(normalizeEgyptianPhone('010-1234-5678')).toBe('201012345678')
  })

  it('rejects invalid Egyptian mobiles (wrong prefix / short)', () => {
    expect(resolveContactPhone({ phone: '0101234567' })).toBeNull()       // 10 digits
    expect(resolveContactPhone({ phone: '011012345678' })).toBeNull()     // invalid operator digit
    expect(resolveContactPhone({ parent_phone: '021012345678' })).toBeNull()
  })

  it('contactKindLabel is human-facing', () => {
    expect(contactKindLabel('student')).toBe('رقم الطالب')
    expect(contactKindLabel('parent')).toBe('ولي الأمر')
    expect(contactKindLabel('auto')).toBe('رقم متاح')
  })

  it('preference fallbacks both ways (reports→guardian default, QR→student default)', () => {
    // reports default 'parent': guardian missing → falls back to the student number
    expect(resolveContactPhone({ phone: '01012345678', parent_phone: null }, 'parent'))
      .toEqual({ phone: '201012345678', kind: 'student' })
    // QR default 'student': student missing → falls back to the guardian number
    expect(resolveContactPhone({ phone: null, parent_phone: '01298765432' }, 'student'))
      .toEqual({ phone: '201298765432', kind: 'parent' })
    // each preference with BOTH numbers present picks exactly its side
    expect(resolveContactPhone({ phone: '01012345678', parent_phone: '01298765432' }, 'parent').kind).toBe('parent')
    expect(resolveContactPhone({ phone: '01012345678', parent_phone: '01298765432' }, 'student').kind).toBe('student')
  })
})

describe('validateContactPair — at least ONE number required (068)', () => {
  it('only student phone → valid', () => {
    expect(validateContactPair('01012345678', '')).toEqual({})
  })

  it('only guardian phone → valid', () => {
    expect(validateContactPair('', '01298765432')).toEqual({})
  })

  it('both numbers → valid', () => {
    expect(validateContactPair('01012345678', '01298765432')).toEqual({})
  })

  it('both EMPTY → rejected with the pair-level error', () => {
    const errs = validateContactPair('', '   ')
    expect(errs.contact).toContain('واحدًا على الأقل')
    expect(errs.phone).toBeUndefined()
    expect(errs.parent_phone).toBeUndefined()
  })

  it('invalid formats are flagged per-field', () => {
    const errs = validateContactPair('0101234567', 'abc')
    expect(errs.phone).toBeTruthy()
    expect(errs.parent_phone).toBeTruthy()
    expect(errs.contact).toBeUndefined()
  })
})
