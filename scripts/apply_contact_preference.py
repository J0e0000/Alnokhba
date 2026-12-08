# -*- coding: utf-8 -*-
"""
Recipient phone preference (owner request, 2026-12):
 - Teacher picks WHICH numbers a send-batch uses: students themselves /
   guardians / whatever is available — switchable in the recipient picker,
   whole list re-resolves live (keys stable, selection survives).
 - Reports default to GUARDIANS (fathers); QR links default to STUDENTS;
   welcome / custom / calling queue default to 'auto' (available first).
"""
import io

ROOT = '/home/z/my-project/alnokhba/frontend/'

def rep(path, pairs):
    full = ROOT + path
    t = io.open(full, encoding='utf-8').read()
    misses = []
    for old, new in pairs:
        if old in t:
            t = t.replace(old, new)
        else:
            misses.append(old[:80])
    io.open(full, 'w', encoding='utf-8').write(t)
    print(('✓ ' if not misses else 'PARTIAL ') + path + f' ({len(pairs)-len(misses)}/{len(pairs)})')
    for m in misses:
        print('   MISS: ' + m)

# ════════════════════ RecipientPickerModal.jsx ════════════════════
rep('src/components/RecipientPickerModal.jsx', [
    # imports
    ("import { useEffect, useMemo, useState } from 'react'\nimport Modal from './Modal'\nimport { normalizeArabicSearch } from '../store/WorkspaceStore'",
     "import { useEffect, useMemo, useState } from 'react'\nimport Modal from './Modal'\nimport { normalizeArabicSearch } from '../store/WorkspaceStore'\nimport { resolveContactPhone, contactKindLabel } from '../lib/helpers'"),
    # props + pref state + effective candidates
    ("export default function RecipientPickerModal({ open, onClose, candidates = [], preselected, title, subtitle, onStart }) {",
     "export default function RecipientPickerModal({ open, onClose, candidates = [], preselected, title, subtitle, contactPreference = 'auto', onStart }) {"),
    ("  const [scope, setScope] = useState('all') // all | present | absent | hasphone\n  const [search, setSearch] = useState('')",
     "  const [scope, setScope] = useState('all') // all | present | absent | hasphone\n  const [search, setSearch] = useState('')\n  // CONTACT PREFERENCE (owner request): which numbers does this batch use —\n  // the students themselves, their guardians, or whatever is available.\n  // Producers SUGGEST the contextually right default (reports → guardians,\n  // QR links → students); the teacher switches freely and the whole list\n  // re-resolves live. Keys are stable, so the selection survives a switch —\n  // only the numbers behind them change.\n  const [pref, setPref] = useState(contactPreference)\n  const effectiveCandidates = useMemo(() => {\n    if (pref === 'auto') return candidates\n    return candidates.map((c) => {\n      if (!c.student) return c\n      const contact = resolveContactPhone(c.student, pref)\n      return { ...c, phone: contact ? contact.phone : '', contactKind: contact ? contact.kind : 'auto', disabled: !contact }\n    })\n  }, [candidates, pref])\n  const canSwitchNumbers = candidates.some((c) => c.student && (c.student.phone || c.student.parent_phone))"),
    # recentSent effect keys source
    ("    const ids = [...new Set(candidates.map((c) => c.key).filter(Boolean))]",
     "    const ids = [...new Set(candidates.map((c) => c.key).filter(Boolean))]"),
    # visible filter + counts use the effective list
    ("  const visible = useMemo(() => {\n    const q = normalizeArabicSearch(search)\n    return candidates.filter((c) => {",
     "  const visible = useMemo(() => {\n    const q = normalizeArabicSearch(search)\n    return effectiveCandidates.filter((c) => {"),
    ("    }, [candidates, scope, search])",
     "    }, [effectiveCandidates, scope, search])"),
    ("  const eligibleCount = candidates.filter((c) => !c.disabled).length\n  const selectedCount = [...selected].filter((k) => candidates.some((c) => c.key === k && !c.disabled)).length",
     "  const eligibleCount = effectiveCandidates.filter((c) => !c.disabled).length\n  const selectedCount = [...selected].filter((k) => effectiveCandidates.some((c) => c.key === k && !c.disabled)).length"),
    ("    const next = new Set()\n    for (const c of candidates) {\n      if (c.disabled) continue",
     "    const next = new Set()\n    for (const c of effectiveCandidates) {\n      if (c.disabled) continue"),
    # start(): use effective list + carry the kind of number used
    ("    const items = candidates\n      .filter((c) => selected.has(c.key) && !c.disabled)\n      .map((c) => ({\n        key: c.key, kind: c.kind,\n        student: c.student, phone: c.phone, message: c.message,\n        qrUrl: c.qrUrl, template: c.template, lessonId: c.lessonId,\n      }))",
     "    const items = effectiveCandidates\n      .filter((c) => selected.has(c.key) && !c.disabled)\n      .map((c) => ({\n        key: c.key, kind: c.kind,\n        student: c.student, phone: c.phone, message: c.message,\n        contactKind: c.contactKind || 'auto',\n        qrUrl: c.qrUrl, template: c.template, lessonId: c.lessonId,\n      }))"),
    # switcher UI + row kind badge + footer count
    ("      <div className=\"nk-att-chips mb-2\" role=\"group\" aria-label=\"فلترة المستلمين\">\n        {chip('all', 'الكل', candidates.length)}\n        {chip('present', 'الحاضرون', candidates.filter((c) => c.statusType === 'present').length)}\n        {chip('absent', 'الغائبون', candidates.filter((c) => c.statusType === 'absent').length)}\n        {chip('hasphone', 'لديهم رقم صحيح', eligibleCount)}\n      </div>",
     "      {canSwitchNumbers && (\n        <div className=\"flex flex-wrap items-center gap-2 mb-2\" role=\"group\" aria-label=\"الأرقام المستخدمة في القائمة\">\n          <span className=\"text-[.72rem] font-bold text-fg-muted\">الأرقام المستخدمة في القائمة:</span>\n          {[['student', 'أرقام الطلاب'], ['parent', 'أولياء الأمور'], ['auto', 'المتاح أولًا']].map(([key, label]) => (\n            <button\n              key={key}\n              onClick={() => setPref(key)}\n              aria-pressed={pref === key}\n              className={pref === key ? 'nk-att-chip nk-att-chip--on' : 'nk-att-chip'}\n            >\n              {label}\n            </button>\n          ))}\n        </div>\n      )}\n\n      <div className=\"nk-att-chips mb-2\" role=\"group\" aria-label=\"فلترة المستلمين\">\n        {chip('all', 'الكل', effectiveCandidates.length)}\n        {chip('present', 'الحاضرون', effectiveCandidates.filter((c) => c.statusType === 'present').length)}\n        {chip('absent', 'الغائبون', effectiveCandidates.filter((c) => c.statusType === 'absent').length)}\n        {chip('hasphone', 'لديهم رقم متاح', eligibleCount)}\n      </div>"),
    ("                {c.qrUrl && <span className=\"nk-pill nk-pill-gold !text-[.6rem]\">QR جاهز</span>}",
     "                {c.contactKind && c.contactKind !== 'auto' && (\n                  <span className=\"nk-pill nk-pill-neutral !text-[.6rem]\">{contactKindLabel(c.contactKind)}</span>\n                )}\n                {c.qrUrl && <span className=\"nk-pill nk-pill-gold !text-[.6rem]\">QR جاهز</span>}"),
    ("        <span className=\"nk-pill nk-pill-gold me-auto\">{selectedCount} محدد من {candidates.length}</span>",
     "        <span className=\"nk-pill nk-pill-gold me-auto\">{selectedCount} محدد من {effectiveCandidates.length}</span>"),
])

# ════════════════════ ReportsArea.jsx ════════════════════
rep('src/areas/ReportsArea.jsx', [
    # reports → GUARDIANS by default (owner rule)
    ("        const status = row?.status || 'لم يرصد'\n        const contact = resolveContactPhone(s)",
     "        const status = row?.status || 'لم يرصد'\n        // OWNER RULE: session reports go to the GUARDIANS by default.\n        const contact = resolveContactPhone(s, 'parent')"),
    ("        preselect: 'all',\n      })",
     "        preselect: 'all',\n        contactPreference: 'parent', // reports → fathers by default (owner rule)\n      })"),
    # QR links → STUDENTS themselves by default (owner rule)
    ("      const results = await Promise.all(groupStudents.map(async (s) => {\n        const contact = resolveContactPhone(s)",
     "      const results = await Promise.all(groupStudents.map(async (s) => {\n        // OWNER RULE: QR portal links go to the STUDENTS themselves by default.\n        const contact = resolveContactPhone(s, 'student')"),
    ("        title: isArabic ? 'روابط البوابة (QR)' : 'Portal links (QR)',",
     "        title: isArabic ? 'روابط البوابة (QR)' : 'Portal links (QR)',\n        contactPreference: 'student', // QR → students themselves (owner rule)"),
    ("        title: isArabic ? 'رسالة ترحيب جماعية' : 'Bulk welcome message',",
     "        title: isArabic ? 'رسالة ترحيب جماعية' : 'Bulk welcome message',\n        contactPreference: 'auto',"),
    ("      custom: true,\n      title: isArabic ? `رسالة لمحددين — ${group}` : `Message specific people — ${group}`,",
     "      custom: true,\n      contactPreference: 'auto',\n      title: isArabic ? `رسالة لمحددين — ${group}` : `Message specific people — ${group}`,"),
    # pass the preference to the picker
    ("          title={picker.title}\n          subtitle={picker.subtitle}",
     "          title={picker.title}\n          subtitle={picker.subtitle}\n          contactPreference={picker.contactPreference || 'auto'}"),
])

# ════════════════════ WorkspaceStore.jsx — enqueueCalls prefers ════════════════════
rep('src/store/WorkspaceStore.jsx', [
    ("  const enqueueCalls = async (studentList, { note } = {}) => {",
     "  const enqueueCalls = async (studentList, { note, prefer = 'auto' } = {}) => {"),
    ("      const { payload, skipped } = buildCallEnqueuePayload(list, liveSet, effectiveTeacherId, (s) => resolveContactPhone(s), note || null)",
     "      const { payload, skipped } = buildCallEnqueuePayload(list, liveSet, effectiveTeacherId, (s) => resolveContactPhone(s, prefer || 'auto'), note || null)"),
])

# ════════════════════ CallQueueArea.jsx — picker preference switcher ════════════════════
rep('src/components/CallQueueArea.jsx', [
    ("  const [pickerPicked, setPickerPicked] = useState(() => new Set())",
     "  const [pickerPicked, setPickerPicked] = useState(() => new Set())\n  const [callPref, setCallPref] = useState('auto') // student | parent | auto"),
    ("  const enqueuePicked = async () => {\n    const list = (ws.students || []).filter((s) => pickerPicked.has(s.id))\n    if (!list.length) return\n    setBusy('enqueue')\n    const res = await ws.enqueueCalls(list)",
     "  const enqueuePicked = async () => {\n    const list = (ws.students || []).filter((s) => pickerPicked.has(s.id))\n    if (!list.length) return\n    setBusy('enqueue')\n    const res = await ws.enqueueCalls(list, { prefer: callPref })"),
    ("          <input\n            className=\"glass-input rounded-xl px-3.5 py-2.5 text-sm w-full mb-2\"\n            placeholder={isArabic ? 'بحث بالاسم أو الكود أو الرقم...' : 'Search name / code / phone...'}",
     "          <div className=\"flex flex-wrap items-center gap-2 mb-2\" role=\"group\" aria-label=\"الأرقام المستخدمة\">\n            <span className=\"text-[.72rem] font-bold text-fg-muted\">الأرقام المستخدمة:</span>\n            {[['student', 'أرقام الطلاب'], ['parent', 'أولياء الأمور'], ['auto', 'المتاح أولًا']].map(([key, label]) => (\n              <button\n                key={key}\n                onClick={() => setCallPref(key)}\n                aria-pressed={callPref === key}\n                className={callPref === key ? 'nk-att-chip nk-att-chip--on' : 'nk-att-chip'}\n              >\n                {label}\n              </button>\n            ))}\n          </div>\n          <input\n            className=\"glass-input rounded-xl px-3.5 py-2.5 text-sm w-full mb-2\"\n            placeholder={isArabic ? 'بحث بالاسم أو الكود أو الرقم...' : 'Search name / code / phone...'}"),
])

# ════════════════════ MessageQueueModal.jsx — show which number was used ════════════════════
rep('src/components/MessageQueueModal.jsx', [
    ("      <p className=\"text-sm mb-2\"><strong>{recipientLabel}:</strong> {recipientName}</p>",
     "      <p className=\"text-sm mb-2\">\n        <strong>{recipientLabel}:</strong> {recipientName}\n        {item.contactKind && item.contactKind !== 'auto' && (\n          <span className=\"nk-pill nk-pill-neutral !text-[.62rem] ms-2 align-middle\">{contactKindLabel(item.contactKind)}</span>\n        )}\n      </p>"),
])

print('DONE preference feature pass.')
