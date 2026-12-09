import { useEffect, useMemo, useState, useRef } from 'react'
import Modal from './Modal'
import { useLanguage } from '../context/LanguageContext'
import { sanitizePhone, isValidPhone, validateContactPair, GRADES_BY_STAGE, formatWhatsAppPhone, isStageCompatible, studentExtraGroups } from '../lib/helpers'

import { gradeLabel, stageCategoryLabel } from '../lib/helpers'
const FIRST_STAGE = Object.values(GRADES_BY_STAGE)[0][0]

// OWNER LIVE-REVIEW (item 5): the edit-student modal printed a green
// «WhatsApp: …» hint for demo/placeholder numbers — +201000000000 is the
// demo filler, not a real reachable WhatsApp number, so the green
// validation-looking line lied. The hint hides for the placeholder and
// for empty values. Pure.
const PLACEHOLDER_PHONE_DIGITS = '201000000000'
export const showWhatsAppHint = (value) => {
  const digits = String(value || '').replace(/\D/g, '')
  if (!digits) return false
  return digits !== PLACEHOLDER_PHONE_DIGITS && digits !== PLACEHOLDER_PHONE_DIGITS.replace(/^20/, '')
}

// ═══════════════════════════════════════════════════════════════════════════
// STUDENT MODAL — create/edit with stage↔group consistency (spec 1–3, 26):
//  • Stage is ALWAYS a controlled selector (never free text).
//  • Selecting a group INHERITS the group's stage (group is authoritative).
//  • Selecting a stage filters the group list to compatible groups only —
//    an invalid stage/group combination cannot be created.
//  • Legacy dirty stage values (bare category / free text) still render
//    instead of breaking the select; compatibility is CATEGORY-based.
//  • Multi-group (extra_groups): when `multiGroup` is on (DB column exists)
//    the teacher can attach the SAME student to additional groups via chips.
//    The primary group stays authoritative for the student's stage; extra
//    groups never change it. With the flag off the modal renders exactly
//    like the single-group version.
// ═══════════════════════════════════════════════════════════════════════════
//  • Flexible contacts (migration 068): when `parentPhoneEnabled` is on
//    (students.parent_phone column exists) the form carries TWO optional
//    numbers — student phone and guardian phone. Each is valid alone; the
//    save is rejected ONLY when both are empty. With the flag off the modal
//    renders exactly like the single-phone version.
export default function StudentModal({ open, onClose, onSave, student, groups, groupMeta, students, multiGroup = false, parentPhoneEnabled = false, isSaving: externalSaving }) {
  // P1 FIX (QA 2026-12): 955fd6d5 passed `isArabic` to gradeLabel/
  // stageCategoryLabel in the stage select but never DEFINED it — opening
  // this modal (add OR edit student) threw ReferenceError: isArabic is not
  // defined and the students area crashed into the error card.
  const { isArabic } = useLanguage()
  const [form, setForm] = useState({ name: '', phone: '', parent_phone: '', stage: FIRST_STAGE, group: groups?.[0] || '', extra: [] })
  const [errors, setErrors] = useState({})
  const [hasChanged, setHasChanged] = useState(false)
  const [stageInherited, setStageInherited] = useState(false)
  const [stageClearedGroup, setStageClearedGroup] = useState(false)
  const originalRef = useRef(null)
  const nameRef = useRef(null)

  const meta = groupMeta || {}

  useEffect(() => {
    if (student) {
      const f = { name: student.name || '', phone: student.phone || '', parent_phone: student.parent_phone || '', stage: student.stage || FIRST_STAGE, group: student.group_name || student.group || groups?.[0] || '', extra: studentExtraGroups(student) }
      setForm(f)
      originalRef.current = f
    } else {
      const f = { name: '', phone: '', parent_phone: '', stage: FIRST_STAGE, group: groups?.[0] || '', extra: [] }
      setForm(f)
      originalRef.current = f
    }
    setErrors({})
    setHasChanged(false)
    setStageInherited(false)
    setStageClearedGroup(false)
    // Focus name input when modal opens
    setTimeout(() => nameRef.current?.focus(), 100)
  }, [student, open, groups])

  // Groups compatible with the currently selected stage (empty group stage =
  // compatible — legacy groups without a stage never block creation).
  const compatibleGroups = useMemo(
    () => (groups || []).filter((g) => isStageCompatible(form.stage, meta[g]?.stage)),
    [groups, meta, form.stage],
  )

  const diffFromOriginal = (next) => {
    if (!originalRef.current) return Object.values(next).some((v) => (Array.isArray(v) ? v.length > 0 : v !== ''))
    return Object.keys(next).some((k) => {
      const a = next[k], b = originalRef.current[k]
      if (Array.isArray(a) || Array.isArray(b)) return JSON.stringify(a) !== JSON.stringify(b)
      return a !== b
    })
  }

  // 44k + 068: live duplicate-contact notice — informational only, over BOTH
  // numbers (student's own and guardian's). The edited student itself is
  // excluded so editing without changing a number doesn't self-flag. Never
  // affects canSave or validation.
  const contactDupe = useMemo(() => {
    const p = String(form.phone || '').trim()
    const g = String(form.parent_phone || '').trim()
    if (!p && !g) return null
    return (students || []).find((s) => s.id !== student?.id
      && ((p && (s.phone === p || s.parent_phone === p)) || (g && (s.phone === g || s.parent_phone === g)))) || null
  }, [students, form.phone, form.parent_phone, student])

  const handleChange = (field, value) => {
    setForm((prev) => {
      const next = { ...prev, [field]: value }
      setHasChanged(diffFromOriginal(next))
      return next
    })
    // Clear error for this field
    if (errors[field]) setErrors((prev) => { const n = { ...prev }; delete n[field]; return n })
  }

  // Stage changed by hand → drop an incompatible group BEFORE it can be saved,
  // and tell the teacher why (spec 2: prevent invalid combinations silently
  // blocking save; spec 3: only compatible groups listed).
  const handleStageChange = (value) => {
    setStageInherited(false)
    const groupStillCompatible = !form.group || isStageCompatible(value, meta[form.group]?.stage)
    if (!groupStillCompatible) {
      setStageClearedGroup(true)
      handleChange('group', '')
    } else {
      setStageClearedGroup(false)
    }
    handleChange('stage', value)
    // Extra groups must also survive the stage check — incompatible ones are
    // dropped the same way the primary group is (visible: their chips vanish).
    if (multiGroup && form.extra.some((g) => !isStageCompatible(value, meta[g]?.stage))) {
      handleChange('extra', form.extra.filter((g) => isStageCompatible(value, meta[g]?.stage)))
    }
  }

  // Group chosen → stage is INHERITED from the group (authoritative context).
  const handleGroupChange = (groupName) => {
    if (!groupName) { handleChange('group', ''); return }
    const groupStage = meta[groupName]?.stage || ''
    if (groupStage && !isStageCompatible(form.stage, groupStage)) {
      setStageInherited(true)
      setStageClearedGroup(false)
      setForm((prev) => {
        const next = { ...prev, group: groupName, stage: groupStage, extra: prev.extra.filter((g) => g !== groupName) }
        setHasChanged(diffFromOriginal(next))
        return next
      })
      if (errors.stage) setErrors((prev) => { const n = { ...prev }; delete n.stage; return n })
      return
    }
    if (groupStage && groupStage !== form.stage) setStageInherited(true)
    setForm((prev) => {
      const next = { ...prev, group: groupName, extra: prev.extra.filter((g) => g !== groupName) }
      setHasChanged(diffFromOriginal(next))
      return next
    })
  }

  // Extra-group chips: adding/removing never touches the primary group or the
  // inherited stage — it only extends where else this student appears.
  const toggleExtra = (groupName) => {
    setForm((prev) => {
      const extra = prev.extra.includes(groupName) ? prev.extra.filter((g) => g !== groupName) : [...prev.extra, groupName]
      const next = { ...prev, extra }
      setHasChanged(diffFromOriginal(next))
      return next
    })
  }

  // Candidates for the «add group» select: compatible, not primary, not already added.
  const extraCandidates = useMemo(
    () => compatibleGroups.filter((g) => g !== form.group && !form.extra.includes(g)),
    [compatibleGroups, form.group, form.extra],
  )

  const validate = () => {
    let errs = {}
    if (!form.name.trim()) errs.name = 'مطلوب'
    // Flexible contacts (migration 068): each number is optional alone — the
    // pair is rejected ONLY when both are empty. When the parent_phone column
    // is not migrated yet (probe off) the legacy single-field rules apply.
    if (parentPhoneEnabled) {
      errs = { ...errs, ...validateContactPair(form.phone, form.parent_phone) }
    } else if (form.phone && !isValidPhone(form.phone)) {
      errs.phone = 'رقم غير صحيح'
    }
    setErrors(errs)
    return Object.keys(errs).length === 0
  }


  const submit = (e) => {
    e.preventDefault()
    if (!validate()) return
    onSave({
      ...form,
      phone: sanitizePhone(form.phone),
      parent_phone: parentPhoneEnabled ? (sanitizePhone(form.parent_phone) || null) : undefined,
      extra_groups: multiGroup ? form.extra.filter((g) => g !== form.group) : undefined,
    })
  }

  const saving = externalSaving || false
  const canSave = hasChanged && !saving && Object.keys(errors).length === 0
  // A legacy stage value (bare "ثانوي", free text) isn't in the canonical
  // optgroups — render it as an extra option so the select never lies.
  const stageIsCanonical = Object.values(GRADES_BY_STAGE).flat().includes(form.stage)
  const legacyStageLabel = stageIsCanonical ? null : (form.stage || '')

  return (
    <Modal open={open} onClose={onClose} title={student ? 'تعديل بيانات الطالب' : 'إضافة طالب'}>
      <form onSubmit={submit} className='space-y-3'>
        <div>
          <label className='block text-sm text-fg-subtle mb-1'>اسم الطالب</label>
          <input
            ref={nameRef}
            required value={form.name} onChange={(e) => handleChange('name', e.target.value)}
            className={`w-full glass-input border rounded-lg px-3 py-2 text-sm outline-none focus:border-brand-gold ${errors.name ? 'border-rose-500' : 'border-subtle'}`}
          />
          {errors.name && <p className='text-rose-400 text-[11px] mt-1'>اسم الطالب مطلوب</p>}
        </div>
        {parentPhoneEnabled ? (
          // Flexible contacts (migration 068): two OPTIONAL numbers — the
          // save is rejected only when BOTH are empty (errors.contact).
          <div>
            <div className='grid grid-cols-1 sm:grid-cols-2 gap-3'>
              <div>
                <label className='block text-sm text-fg-subtle mb-1'>رقم الطالب <span className='text-[10px]'>(اختياري)</span></label>
                <input
                  value={form.phone} onChange={(e) => handleChange('phone', e.target.value)} dir='ltr'
                  placeholder='01xxxxxxxxx'
                  className={`w-full glass-input border rounded-lg px-3 py-2 text-sm outline-none focus:border-brand-gold ${errors.phone ? 'border-rose-500' : 'border-subtle'}`}
                />
                {errors.phone && <p className='text-rose-400 text-[11px] mt-1'>{errors.phone}</p>}
                {showWhatsAppHint(form.phone) && !errors.phone && <p className='text-emerald-400 text-[11px] mt-1' dir='ltr'>WhatsApp: {formatWhatsAppPhone(form.phone)}</p>}
              </div>
              <div>
                <label className='block text-sm text-fg-subtle mb-1'>رقم ولي الأمر <span className='text-[10px]'>(اختياري)</span></label>
                <input
                  value={form.parent_phone} onChange={(e) => handleChange('parent_phone', e.target.value)} dir='ltr'
                  placeholder='01xxxxxxxxx'
                  className={`w-full glass-input border rounded-lg px-3 py-2 text-sm outline-none focus:border-brand-gold ${errors.parent_phone ? 'border-rose-500' : 'border-subtle'}`}
                />
                {errors.parent_phone && <p className='text-rose-400 text-[11px] mt-1'>{errors.parent_phone}</p>}
                {showWhatsAppHint(form.parent_phone) && !errors.parent_phone && <p className='text-emerald-400 text-[11px] mt-1' dir='ltr'>WhatsApp: {formatWhatsAppPhone(form.parent_phone)}</p>}
              </div>
            </div>
            {errors.contact && <p className='text-rose-400 text-[11px] mt-1'>{errors.contact}</p>}
            {!errors.contact && (
              <p className='text-[11px] m-0 mt-1' style={{ color: 'var(--fg-muted, #94A3B8)' }}>
                يكفي رقم واحد على الأقل — الرقم المتاح هو اللي هيُستخدم في واتساب وقائمة الاتصال تلقائيًا.
              </p>
            )}
            {contactDupe && (
              <p className='text-[11px] m-0 mt-1' style={{ color: 'var(--warn-strong)' }}>
                نفس الرقم مسجّل للطالب «{contactDupe.name}» — سيُسمح بالحفظ عادي (أخوة لنفس الوالد).
              </p>
            )}
          </div>
        ) : (
          <div>
            <label className='block text-sm text-fg-subtle mb-1'>رقم الهاتف (واتساب)</label>
            <input
              value={form.phone} onChange={(e) => handleChange('phone', e.target.value)} dir='ltr'
              placeholder='01xxxxxxxxx'
              className={`w-full glass-input border rounded-lg px-3 py-2 text-sm outline-none focus:border-brand-gold ${errors.phone ? 'border-rose-500' : 'border-subtle'}`}
            />
            {errors.phone && <p className='text-rose-400 text-[11px] mt-1'>رقم الهاتف غير صحيح أو يجب أن يكون رقمًا مصريًا من 11 رقمًا</p>}
            {showWhatsAppHint(form.phone) && !errors.phone && <p className='text-emerald-400 text-[11px] mt-1' dir='ltr'>WhatsApp: {formatWhatsAppPhone(form.phone)}</p>}
            {contactDupe && (
              <p className='text-[11px] m-0 mt-1' style={{ color: 'var(--warn-strong)' }}>
                نفس رقم ولي الأمر مسجّل للطالب «{contactDupe.name}» — سيُسمح بالحفظ عادي (أخوة لنفس الوالد).
              </p>
            )}
          </div>
        )}

        <div className='grid grid-cols-2 gap-3'>
          <div>
            <label className='block text-sm text-fg-subtle mb-1'>المرحلة</label>
            <select
              value={form.stage} onChange={(e) => handleStageChange(e.target.value)}
              className='w-full glass-input border border-subtle rounded-lg px-3 py-2 text-sm outline-none focus:border-brand-gold'
            >
              {legacyStageLabel && <option value={form.stage}>{legacyStageLabel}</option>}
              {Object.entries(GRADES_BY_STAGE).map(([category, grades]) => (
                <optgroup key={category} label={stageCategoryLabel(category, isArabic)}>
                  {grades.map((g) => <option key={g} value={g}>{gradeLabel(g, isArabic)}</option>)}
                </optgroup>
              ))}
            </select>
          </div>
          <div>
            <label className='block text-sm text-fg-subtle mb-1'>المجموعة الأساسية</label>
            <select
              value={form.group} onChange={(e) => handleGroupChange(e.target.value)}
              className='w-full glass-input border border-subtle rounded-lg px-3 py-2 text-sm outline-none focus:border-brand-gold'
            >
              <option value=''>بدون مجموعة</option>
              {compatibleGroups.map((g) => <option key={g} value={g}>{g}{meta[g]?.stage ? ` — ${meta[g].stage}` : ''}</option>)}
              {!compatibleGroups.length && <option value=''>لا توجد مجموعات متوافقة بعد</option>}
            </select>
          </div>
        </div>
        {stageInherited && (
          <p className='text-[11px] m-0' style={{ color: 'var(--info-strong)' }}>
            ⓘ تم تحديد المرحلة تلقائيًا من المجموعة — المجموعة هي المرجع لمرحلة الطالب.
          </p>
        )}
        {stageClearedGroup && (
          <p className='text-[11px] m-0' style={{ color: 'var(--warn-strong)' }}>
            المجموعة السابقة لا تطابق المرحلة المختارة — تم فصل الطالب عنها؛ اختر مجموعة متوافقة.
          </p>
        )}
        {student && student.group_name && form.group === student.group_name && !isStageCompatible(form.stage, meta[form.group]?.stage) && (
          <p className='text-[11px] m-0' style={{ color: 'var(--warn-strong)' }}>
            بيانات قديمة: مرحلة الطالب ({form.stage}) لا تطابق مرحلة مجموعته ({meta[form.group]?.stage || 'غير محددة'}).
          </p>
        )}

        {multiGroup && (
          <div>
            <label className='block text-sm text-fg-subtle mb-1'>مجموعات إضافية</label>
            {!!form.extra.length && (
              <div className='flex flex-wrap gap-2 mb-2'>
                {form.extra.map((g) => (
                  <button
                    key={g} type='button' onClick={() => toggleExtra(g)}
                    className='inline-flex items-center gap-1 rounded-full px-3 py-1 text-xs font-bold border border-brand-gold/60 bg-brand-gold/10 text-fg hover:bg-brand-gold/20 transition-colors'
                    title='إزالة من المجموعات الإضافية'
                  >
                    {g} <span aria-hidden>✕</span>
                  </button>
                ))}
              </div>
            )}
            {!!extraCandidates.length && (
              <select
                value='' onChange={(e) => e.target.value && toggleExtra(e.target.value)}
                className='w-full glass-input border border-subtle rounded-lg px-3 py-2 text-sm outline-none focus:border-brand-gold'
              >
                <option value=''>+ أضف الطالب لمجموعة أخرى…</option>
                {extraCandidates.map((g) => <option key={g} value={g}>{g}{meta[g]?.stage ? ` — ${meta[g].stage}` : ''}</option>)}
              </select>
            )}
            <p className='text-[11px] m-0 mt-1' style={{ color: 'var(--fg-muted, #94A3B8)' }}>
              ⓘ نفس الطالب يظهر في الحصص والواجبات والامتحانات لكل مجموعة موجودة فيها (الأساسية + الإضافية).
            </p>
          </div>
        )}

        <div className='flex gap-2'>
          <button
            type='button'
            onClick={onClose}
            className='flex-1 glass-input font-bold py-3 rounded-xl text-sm text-fg-subtle hover:bg-white/10 transition-colors'
          >
            إلغاء
          </button>
          <button
            type='submit'
            disabled={!canSave}
            className='flex-1 btn-glow font-bold py-3 rounded-xl text-sm disabled:opacity-40 disabled:cursor-not-allowed transition-opacity'
          >
            {saving ? '⏳ جاري الحفظ...' : 'حفظ'}
          </button>
        </div>
      </form>
    </Modal>
  )
}
