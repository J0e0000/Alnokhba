import { useMemo, useState, useEffect, useRef } from 'react'
import Icon from '../components/icons'
import { useBranding } from '../context/BrandingContext'
import { useWorkspace, useWorkspaceMeta, normalizeArabicSearch } from '../store/WorkspaceStore'
import { useUI } from '../shell/UIContext'
import StudentModal from '../components/StudentModal'
import StudentQRModal from '../components/StudentQRModal'
import LeaderboardPanel from '../components/LeaderboardPanel'
import CustomMessageModal from '../components/CustomMessageModal'
import { SkeletonTableRows } from '../components/Skeleton'
import { checkAcademicWarning, buildWhatsAppUrl, normalizeEgyptianPhone, isValidPhone, openWhatsAppUrl, GRADES_BY_STAGE, STAGE_CATEGORIES, stageCategoryOf, isStageCompatible, resolveContactPhone } from '../lib/helpers'
import { gradeLabel, stageCategoryLabel } from '../lib/helpers'
import { CK, saveCheckpoint, loadCheckpoint, clearCheckpoint } from '../lib/checkpoints'
import { getOrCreateStudentToken, buildStudentQRLink, buildQRMessage } from '../lib/qrPdfWhatsApp'
import useContextMenu from '../hooks/useContextMenu'
import { printStudentsCardsPdf, printPlaceholderCardsPdf, CARD_STYLES, getSavedCardStyle, saveCardStyle } from '../lib/studentCardPdf'

// ═══════════════════════════════════════════════════════════════════════════
// STUDENTS AREA — student-management round (spec 3–8, 21–26):
//  • Stage SEGMENTED FILTER (الكل / ابتدائي / إعدادي / ثانوي) — stages are
//    visually separated, no giant mixed list unless "الكل" is chosen (spec 4).
//  • Bulk toolbar appears ONLY when records are selected (spec 22): one
//    primary action + "More" menu — compact bottom bar on phones (spec 25).
//  • Batch operations (spec 24): group assignment & deletion are ONE .in()
//    round-trip; failures are counted and reported, never silent.
//  • Consequential bulk actions confirm with the exact scope (spec 23).
//  • BULK ADD ends in a result screen with ready-to-send QR/messages and
//    per-student selection (spec 5–7) — nothing sends automatically.
// ═══════════════════════════════════════════════════════════════════════════
export default function StudentsArea() {
  const ws = useWorkspace()
  const wsMeta = useWorkspaceMeta()
  const ui = useUI()
  const { centerName } = useBranding()
  const { isArabic } = ws
  const [search, setSearch] = useState('')
  // OWNER REQUEST — mobile search dock: tracks focus so the dock can expand
  // and ride above the iOS keyboard (see the visualViewport effect below).
  const [searchFocused, setSearchFocused] = useState(false)
  const [stageFilter, setStageFilter] = useState('الكل')
  const [groupFilter, setGroupFilter] = useState('all')
  const [statusFilter, setStatusFilter] = useState('all')
  const [selected, setSelected] = useState(new Set())
  const [studentModal, setStudentModal] = useState({ open: false, student: null })
  const [qrModal, setQrModal] = useState({ open: false, student: null })
  const [bulkAddOpen, setBulkAddOpen] = useState(false)
  const [assignOpen, setAssignOpen] = useState(false)
  const [customComposer, setCustomComposer] = useState(null) // selected students → CustomMessageModal
  const [moreOpen, setMoreOpen] = useState(false)
  const [busyBulk, setBusyBulk] = useState('')
  const [cardsPrintOpen, setCardsPrintOpen] = useState(false)
  const [placeholderCount, setPlaceholderCount] = useState(8)
  // 💳 card style (notes #30/#32): FOUR gradient faces Youssef picks from —
  // persisted on this device via the lib, applied to every print path.
  const [cardStyle, setCardStyle] = useState(() => getSavedCardStyle())
  const changeCardStyle = (id) => setCardStyle(saveCardStyle(id))

  // Mobile search dock keyboard handling: visualViewport is the only reliable
  // iOS keyboard signal. Expose how much the keyboard shrinks the viewport as
  // --nk-kb-inset; .nk-search-dock--focus adds it to its bottom offset so the
  // field never hides behind the keyboard. No layout/logic side effects.
  useEffect(() => {
    const vv = window.visualViewport
    if (!vv) return undefined
    const update = () => {
      const kb = Math.max(0, Math.round(window.innerHeight - vv.height - vv.offsetTop))
      document.documentElement.style.setProperty('--nk-kb-inset', `${kb}px`)
    }
    update()
    vv.addEventListener('resize', update)
    vv.addEventListener('scroll', update)
    return () => {
      vv.removeEventListener('resize', update)
      vv.removeEventListener('scroll', update)
      document.documentElement.style.removeProperty('--nk-kb-inset')
    }
  }, [])

  // Task 42: التبويب «المؤرشفون» يسحب من ws.archivedStudents بدل النشطين —
  // بحث + فلتر المجموعة/المرحلة شغالين، وفلتر الحالة الفرعية لا ينطبق هنا.
  const sourcePool = statusFilter === 'archived' ? (ws.archivedStudents || []) : ws.students

  const filtered = useMemo(() => {
    const q = normalizeArabicSearch(search)
    return sourcePool.filter((s) => {
      const searchable = normalizeArabicSearch([s.name, s.phone, s.code, s.stage, s.group_name].filter(Boolean).join(' '))
      if (q && !searchable.includes(q)) return false
      if (groupFilter !== 'all' && s.group_name !== groupFilter) return false
      // Stage filter is CATEGORY-based so it matches both full grades
      // ("الثالث الإعدادي") and legacy category values ("إعدادي").
      if (stageFilter !== 'الكل' && stageCategoryOf(s.stage) !== stageFilter) return false
      if (statusFilter === 'present' && s.attendance_status !== 'حاضر') return false
      if (statusFilter === 'absent' && s.attendance_status !== 'غائب') return false
      if (statusFilter === 'warning' && !checkAcademicWarning(ws.examScoresByStudent[s.id] || [])) return false
      if (statusFilter === 'hw_missing' && !(s.hw_status === 'لم يتم' || s.hw_status === 'ناقص')) return false
      return true
    })
  }, [sourcePool, ws.examScoresByStudent, search, stageFilter, groupFilter, statusFilter])

  // Pool for the leaderboard (قائمة المتصدرين): stage + group filters apply
  // so the top list is contextual, but the text search and the status filter
  // deliberately do NOT — typing or filtering "غائب" must never empty the
  // leaderboard. Ranking itself (ties, podium, rank titles) lives in the
  // LeaderboardPanel component.
  const leaderboardPool = useMemo(() => ws.students.filter((s) => {
    if (groupFilter !== 'all' && s.group_name !== groupFilter) return false
    if (stageFilter !== 'الكل' && stageCategoryOf(s.stage) !== stageFilter) return false
    return true
  }), [ws.students, stageFilter, groupFilter])

  const toggleSelect = (id) => setSelected((prev) => {
    const n = new Set(prev)
    if (n.has(id)) n.delete(id); else n.add(id)
    return n
  })

  const allFilteredSelected = filtered.length > 0 && filtered.every((s) => selected.has(s.id))
  const toggleSelectAll = () => setSelected((prev) => {
    if (filtered.every((s) => prev.has(s.id))) {
      const n = new Set(prev)
      filtered.forEach((s) => n.delete(s.id))
      return n
    }
    return new Set([...prev, ...filtered.map((s) => s.id)])
  })

  const selectedStudents = useMemo(
    () => [...selected].map((id) => ws.students.find((s) => s.id === id)).filter(Boolean),
    [selected, ws.students],
  )

  const sendWhatsApp = (student, message) => {
    // Flexible contacts (068): the AVAILABLE number wins — student phone or
    // guardian phone, whichever exists.
    const contact = resolveContactPhone(student)
    if (!contact) return
    const url = buildWhatsAppUrl(contact.phone, message)
    openWhatsAppUrl(url)
  }

  // QR button → opens the link card (visible link + copy + WhatsApp + QR download).
  const openStudentQR = (student) => setQrModal({ open: true, student })

  // ── Bulk actions (spec 21–24) ─────────────────────────────────────────
  // Bulk message (owner request: "send messages to specific people"): the
  // selected students go to the CUSTOM COMPOSER first — write the text once,
  // placeholders ({studentName} {group} {date}) personalize it per student,
  // and the send queue stays the only sender. The old behavior blindly queued
  // the welcome template with no chance to write an actual message.
  const bulkMessage = () => {
    // Flexible contacts (068): a student reachable through his GUARDIAN's
    // number is exactly as sendable — filtering on the student's own phone
    // used to dead-end him with «لا يوجد طلاب محددون لديهم أرقام صحيحة»
    // even though the composer resolves guardian numbers just fine.
    const targets = selectedStudents.filter((s) => resolveContactPhone(s))
    if (!targets.length) { ws.showToast?.('لا يوجد طلاب محددون لديهم أرقام صحيحة', 'error'); return }
    setMoreOpen(false)
    setCustomComposer(targets)
  }

  const bulkAssignGroup = async (groupName) => {
    setAssignOpen(false)
    const groupStage = ws.groupMeta[groupName]?.stage || ''
    const stageChanges = selectedStudents.filter((s) => groupStage && s.stage !== groupStage).length
    const ok = await ui.askConfirm(
      isArabic
        ? `سيتم نقل ${selectedStudents.length} طالب إلى مجموعة «${groupName}»${stageChanges > 0 ? ` وتحديث مرحلة ${stageChanges} طالب لتطابق مرحلة المجموعة (${groupStage})` : ''}.`
        : `Move ${selectedStudents.length} students to "${groupName}"${stageChanges > 0 ? ` and align ${stageChanges} stages to the group's stage (${groupStage})` : ''}.`,
      { title: isArabic ? 'تغيير مجموعة الطلاب' : 'Change student group', confirmLabel: isArabic ? 'نقل الطلاب' : 'Move students' },
    )
    if (!ok) return
    setBusyBulk('assign')
    const res = await ws.bulkAssignGroup([...selected], groupName, groupStage)
    setBusyBulk('')
    if (res.ok > 0) {
      ws.showToast?.(isArabic ? `تم نقل ${res.ok} طالب${res.failed ? ` — فشل ${res.failed}` : ''}` : `Moved ${res.ok} students${res.failed ? ` — ${res.failed} failed` : ''}`, res.failed ? 'info' : 'success')
      setSelected(new Set())
    }
  }

  const bulkQRQueue = async () => {
    setMoreOpen(false)
    const targets = selectedStudents.filter((s) => s.phone && isValidPhone(s.phone))
    if (!targets.length) { ws.showToast?.('لا يوجد طلاب محددون لديهم أرقام صحيحة', 'error'); return }
    setBusyBulk('qr')
    // PERF: token ops are independent per-student row upserts — run them in
    // parallel instead of one await per student (N× round-trip → 1×).
    const template = ws.settings?.qr_message_template || ''
    const results = await Promise.all(targets.map(async (s) => {
      const token = await getOrCreateStudentToken(s.id)
      if (!token) return null
      const link = buildStudentQRLink(token)
      return { key: s.id, kind: 'qr_link', student: s, phone: normalizeEgyptianPhone(s.phone), message: buildQRMessage(s.name, link, template), qrUrl: link, template }
    }))
    const items = results.filter(Boolean)
    setBusyBulk('')
    if (!items.length) { ws.showToast?.('تعذر تجهيز روابط البوابة', 'error'); return }
    ui.startQueue(items)
  }

  // EXPORT moved to the Admin panel only (owner request): data export is an
  // admin-level action — no CSV button in teacher-facing panes anymore.

  const bulkDelete = async () => {
    setMoreOpen(false)
    const ok = await ui.askConfirm(
      isArabic
        ? `سيتم حذف ${selectedStudents.length} طالب نهائيًا من السيرفر مع سجلات حضورهم ودرجاتهم. لا يمكن التراجع عن حذف سجلاتهم من السيرفر (التراجع من الشاشة متاح للحفظ المؤقت فقط).`
        : `${selectedStudents.length} students will be permanently deleted with their records.`,
      { title: isArabic ? 'حذف الطلاب المحددين' : 'Delete selected students', confirmLabel: isArabic ? 'حذف نهائي' : 'Delete permanently', danger: true },
    )
    if (!ok) return
    setBusyBulk('delete')
    const res = await ws.bulkDeleteStudents(selectedStudents)
    setBusyBulk('')
    if (res.ok > 0) {
      ws.showToast?.(isArabic ? `تم حذف ${res.ok} طالب${res.failed ? ` — فشل ${res.failed}` : ''}` : `Deleted ${res.ok} students${res.failed ? ` — ${res.failed} failed` : ''}`, res.failed ? 'info' : 'success')
      setSelected(new Set())
    }
  }

  // NOTE: attendance & homework are SESSION-ONLY actions (الحصة) — they are
  // deliberately NOT available from this table (neither per-row nor bulk),
  // per teacher request. This table is identity/contact management only.

  // ── Task 65 — right-click / long-press على صف الطالب: قائمة سياقية بكل
  //    الإجراءات المتاحة لنفس الطالب (نفس مسارات الأزرار الموجودة بالفعل).
  const { triggerProps, contextMenu } = useContextMenu()
  const studentMenuItems = (s, archivedView) => {
    if (archivedView) {
      return [
        { icon: 'rotate-ccw', label: isArabic ? 'استرجاع الطالب' : 'Restore student', onClick: () => ws.restoreStudents?.([s.id]) },
        { icon: 'file-text', label: isArabic ? 'فتح سجل الطالب' : 'Open student history', onClick: () => ui.openStudentHistory(s.id) },
      ]
    }
    const items = [
      { icon: 'file-text', label: isArabic ? 'فتح سجل الطالب' : 'Open student history', onClick: () => ui.openStudentHistory(s.id) },
      { icon: 'pencil', label: isArabic ? 'تعديل بيانات الطالب' : 'Edit student', onClick: () => setStudentModal({ open: true, student: s }) },
      {
        icon: 'phone',
        label: isArabic ? 'واتساب الطالب' : 'WhatsApp student',
        disabled: !resolveContactPhone(s),
        onClick: () => sendWhatsApp(s, (ws.settings?.msg_welcome || 'مرحبًا {studentName}').replace('{studentName}', s.name)),
      },
      ...(ws.callQueueEnabled
        ? [{
            icon: 'phone-call',
            label: isArabic ? 'إضافة لقائمة الاتصال' : 'Add to calling queue',
            disabled: !resolveContactPhone(s),
            onClick: () => ws.enqueueCalls([s]),
          }]
        : []),
      { icon: 'scan', label: isArabic ? 'رابط البوابة (QR)' : 'Portal link (QR)', onClick: () => openStudentQR(s) },
      selected.has(s.id)
        ? { icon: 'check-square', label: isArabic ? 'إلغاء تحديد الطالب' : 'Unselect student', onClick: () => toggleSelect(s.id) }
        : { icon: 'square', label: isArabic ? 'تحديد الطالب' : 'Select student', onClick: () => toggleSelect(s.id) },
      'sep',
      {
        icon: 'trash',
        label: isArabic ? 'حذف الطالب' : 'Delete student',
        danger: true,
        onClick: async () => {
          const ok = await ui.askConfirm(`حذف الطالب ${s.name}؟ لا يمكن التراجع عن حذف سجلاته من السيرفر.`, { danger: true, confirmLabel: 'حذف' })
          if (ok) ws.deleteStudent(s)
        },
      },
    ]
    return items
  }

  // Bulkbar إثراء (Task 65): نسخ أرقام المحددين (الاسم TAB الرقم) للصقها
  // في أي مكان — واتساب ويب، إكسل، رسائل جماعية.
  const bulkCopyPhones = async () => {
    setMoreOpen(false)
    // Flexible contacts (068): copy each student's AVAILABLE number.
    const targets = selectedStudents
      .map((s) => ({ s, contact: resolveContactPhone(s) }))
      .filter((x) => x.contact)
    if (!targets.length) { ws.showToast?.(isArabic ? 'لا يوجد أرقام متاحة بين المحددين' : 'No available numbers among the selection', 'error'); return }
    const text = targets.map((x) => `${x.s.name}\t+${x.contact.phone}`).join('\n')
    const ok = await copyText(text)
    ws.showToast?.(
      ok ? (isArabic ? `تم نسخ أرقام ${targets.length} طالب` : `Copied ${targets.length} phone numbers`) : (isArabic ? 'تعذر النسخ' : 'Copy failed'),
      ok ? 'success' : 'error',
    )
  }

  // Bulk → calling queue (migration 068): enqueue every selected student with
  // their available number. Independent from the messaging queue.
  const bulkEnqueueCalls = () => {
    setMoreOpen(false)
    ws.enqueueCalls(selectedStudents)
  }

  // 💳 QR cards (Task 68): Visa-style FRONT/BACK cards on a selectable
  // gradient — 8 fronts per A4 page then the matching backs, with cut
  // guides. ALL selected students print (note #32-5); blanks are simple
  // placeholder stock (note #32-6).
  const printCardsFor = async (targets, { placeholders = 0 } = {}) => {
    setMoreOpen(false)
    if (placeholders) {
      setBusyBulk('placeholders')
      try {
        // note #32-6: blanks are SIMPLE placeholder cards — dashed write-in
        // lines + empty QR tile, no codes, no pool bookkeeping.
        const res = await printPlaceholderCardsPdf(placeholders, { style: cardStyle, centerName })
        if (res?.success) ws.showToast?.(isArabic ? `تم تحميل ${placeholders} كرت فارغ PDF — كرت الطالب الرسمي بيتطبع من صفحته بعد التسجيل` : `Downloaded ${placeholders} blank cards`, 'success')
        else ws.showToast?.(isArabic ? 'تعذر تجهيز الكروت — حاول تاني' : 'Could not build cards — try again', 'error')
      } finally { setBusyBulk('') }
      return
    }
    if (!targets?.length) { ws.showToast?.(isArabic ? 'لا يوجد طلاب للطباعة' : 'No students to print', 'error'); return }
    setBusyBulk('cards')
    ws.showToast?.(isArabic ? `جاري تجهيز كروت ${targets.length} طالب…` : `Preparing ${targets.length} cards…`, 'info')
    // Task 68 review note 3: big centers (500+ students) need live progress —
    // throttled to one toast every ~2.5s so the stack never spams.
    let lastProgressAt = 0
    let lastShownPct = 0
    const onProgress = (done, total) => {
      const pct = Math.min(100, Math.round((done / Math.max(total, 1)) * 100))
      const now = Date.now()
      if (pct >= 100 || (now - lastProgressAt > 2500 && pct > lastShownPct)) {
        lastProgressAt = now
        lastShownPct = pct
        if (pct < 100) ws.showToast?.(isArabic ? `جاري تجهيز الكروت… ${pct}%` : `Preparing cards… ${pct}%`, 'info', 2200)
      }
    }
    try {
      const res = await printStudentsCardsPdf(targets, { style: cardStyle, onProgress, centerName })
      if (res?.success) {
        ws.showToast?.(
          isArabic
            ? `تم تحميل كروت ${res.printed} طالب${res.failed ? ` — تعذر تجهيز ${res.failed}` : ''}`
            : `Downloaded ${res.printed} cards${res.failed ? ` — ${res.failed} failed` : ''}`,
          res.failed ? 'info' : 'success',
        )
        setCardsPrintOpen(false)
      } else {
        ws.showToast?.(isArabic ? 'تعذر تجهيز الكروت — حاول تاني' : 'Could not build cards — try again', 'error')
      }
    } finally { setBusyBulk('') }
  }

  if (ws.loading) return <SkeletonTableRows rows={6} cols={5} />

  return (
    <div>
      <div className="flex flex-wrap items-center justify-between gap-2 mb-4">
        <h1 className="text-lg font-black m-0">{isArabic ? 'الطلاب' : 'Students'}</h1>
        {/* OWNER LIVE-REVIEW (item 4, phone 390px): the three actions used to
            keep their natural width, so «بطاقات QR» dropped to its own row as a
            lonely left-aligned orphan. max-lg:flex-1 + a 45% basis makes the
            first two share row one and the wrapped one stretch evenly; the
            desktop layout (natural widths, right-aligned) is untouched. */}
        <div className="flex flex-wrap gap-2 w-full max-lg:justify-start">
          <button className="btn-navy rounded-xl px-4 py-2.5 text-[.78rem] font-extrabold max-lg:flex-1 max-lg:basis-[45%]" onClick={() => setStudentModal({ open: true, student: null })}>
            <Icon name="user-plus" size={16} /> {isArabic ? 'طالب جديد' : 'Add student'}
          </button>
          <button className="btn-gold rounded-xl px-4 py-2.5 text-[.78rem] font-extrabold max-lg:flex-1 max-lg:basis-[45%]" onClick={() => setBulkAddOpen(true)}>
            <Icon name="users" size={16} /> {isArabic ? 'إضافة طلاب دفعة واحدة' : 'Bulk add'}
          </button>
          <button className="btn-ghost rounded-xl px-4 py-2.5 text-[.78rem] font-extrabold max-lg:flex-1 max-lg:basis-[45%]" onClick={() => setCardsPrintOpen(true)} title={isArabic ? 'كرت QR مطبوع لكل طالب — أو كروت فارغة قبل التسجيل' : 'Printable QR card per student — or blank stock before enrollment'}>
            <Icon name="credit-card" size={16} /> {isArabic ? 'بطاقات QR' : 'QR cards'}
          </button>
        </div>
      </div>

      {/* Leaderboard (قائمة المتصدرين) — ranked by the points balance the
          sessions award; hidden entirely for a brand-new empty account. */}
      {ws.students.length > 0 && (
        <LeaderboardPanel
          students={leaderboardPool}
          ranks={ws.ranks}
          isArabic={isArabic}
          onOpenStudent={(id) => ui.openStudentHistory(id)}
        />
      )}

      {/* OWNER REQUEST — mobile search dock: the search field lives in a
          fixed glass dock above the floating pill nav (thumb reach), so the
          last rows of the list stay reachable one-handed. Same `search`
          state → identical filtering, zero logic change. Desktop (≥1024px)
          keeps the in-toolbar field below. */}
      <div className={`nk-search-dock lg:hidden${searchFocused ? ' nk-search-dock--focus' : ''}`}>
        <div className="nk-search-dock__field">
          <Icon name="search" size={20} className="nk-search-dock__icon" />
          <input
            className="nk-search-dock__input"
            placeholder={isArabic ? 'بحث بالاسم أو الكود أو الهاتف...' : 'Search name / code / phone...'}
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            onFocus={() => setSearchFocused(true)}
            onBlur={() => setSearchFocused(false)}
            aria-label={isArabic ? 'بحث' : 'Search'}
            enterKeyHint="search"
            autoComplete="off"
          />
          {search && (
            <button
              type="button"
              className="nk-search-dock__clear"
              onClick={() => setSearch('')}
              aria-label={isArabic ? 'مسح البحث' : 'Clear search'}
            >
              <Icon name="x" size={14} />
            </button>
          )}
        </div>
      </div>

      {/* Toolbar — on phones only the filters remain here; the search field
          moved to the dock above (owner request). */}
      <div className="flex flex-wrap gap-2 mb-2">
        <div className="max-lg:hidden flex-1 min-w-[190px]">
          <input
            className="glass-input rounded-xl px-3.5 py-2.5 text-sm w-full"
            placeholder={isArabic ? 'بحث بالاسم أو الكود أو الهاتف...' : 'Search name / code / phone...'}
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            aria-label={isArabic ? 'بحث' : 'Search'}
          />
        </div>
        <select className="glass-input rounded-xl px-3 py-2.5 text-[.78rem]" value={groupFilter} onChange={(e) => setGroupFilter(e.target.value)} aria-label={isArabic ? 'المجموعة' : 'Group'}>
          <option value="all">{isArabic ? 'كل المجموعات' : 'All groups'}</option>
          {ws.groups.map((g) => <option key={g} value={g}>{g}</option>)}
        </select>
        <select className="glass-input rounded-xl px-3 py-2.5 text-[.78rem]" value={statusFilter} onChange={(e) => setStatusFilter(e.target.value)} aria-label={isArabic ? 'الحالة' : 'Status'}>
          <option value="all">{isArabic ? 'كل الحالات' : 'All statuses'}</option>
          <option value="present">{isArabic ? 'حاضر اليوم' : 'Present'}</option>
          <option value="absent">{isArabic ? 'غائب' : 'Absent'}</option>
          <option value="warning">{isArabic ? 'إنذار أكاديمي' : 'Academic warning'}</option>
          <option value="hw_missing">{isArabic ? 'واجب ناقص' : 'Homework missing'}</option>
          {(ws.archivedStudents || []).length > 0 && (
            <option value="archived">{isArabic ? `المؤرشفون (${ws.archivedStudents.length})` : `Archived (${ws.archivedStudents.length})`}</option>
          )}
        </select>
      </div>

      {/* Stage separation (spec 4): segmented category filter — each stage is
          one tap away, "الكل" is the only mixed view. */}
      <div className="nk-att-chips mb-3" role="group" aria-label={isArabic ? 'فلترة المرحلة' : 'Stage filter'}>
        {['الكل', ...STAGE_CATEGORIES].map((cat) => {
          const count = cat === 'الكل' ? ws.students.length : ws.students.filter((s) => stageCategoryOf(s.stage) === cat).length
          return (
            <button
              key={cat}
              onClick={() => setStageFilter(cat)}
              aria-pressed={stageFilter === cat}
              className={stageFilter === cat ? 'nk-att-chip nk-att-chip--on' : 'nk-att-chip'}
            >
              {cat === 'الكل' ? (isArabic ? `الكل (${count})` : `All (${count})`) : `${stageCategoryLabel(cat, isArabic)} (${count})`}
            </button>
          )
        })}
      </div>

      {/* Select-all chip (spec 21): only meaningful with results (active view only) */}
      {filtered.length > 0 && statusFilter !== 'archived' && (
        <div className="flex items-center gap-2 mb-2">
          <button className="nk-att-chip" onClick={toggleSelectAll} aria-pressed={allFilteredSelected}>
            <Icon name={allFilteredSelected ? 'check-square' : 'square'} size={15} style={{ marginInlineEnd: 6, verticalAlign: '-0.2em' }} />
            {allFilteredSelected ? (isArabic ? 'إلغاء تحديد الكل' : 'Unselect all') : (isArabic ? `تحديد الكل (${filtered.length})` : `Select all (${filtered.length})`)}
          </button>
        </div>
      )}

      {/* Task 42 — archived view hint */}
      {statusFilter === 'archived' && filtered.length > 0 && (
        <p className="text-[.72rem] text-fg-muted mb-2 leading-relaxed">
          {isArabic
            ? 'المؤرشفون مخفيين عن الحصص والدرجات والتقارير — وسجلهم كله محفوظ. الاسترجاع بيرجعهم فورًا، والأرشفة التلقائية مش هتشيلهم تاني غير لو غابوا عن حصتين جداد للمجموعة.'
            : 'Archived students are hidden from sessions, grades and reports — their full history is kept. Restoring brings them back instantly; re-archiving requires two fresh absences in new group lectures.'}
        </p>
      )}

      {/* Student cards/rows */}
      <div className="grid gap-2 pb-20 lg:pb-0">
        {filtered.map((s) => {
          const isSel = selected.has(s.id)
          const isSavingRow = wsMeta.savingIds.has(s.id)
          const archivedView = statusFilter === 'archived'
          return (
            <div
              key={s.id}
              className={`nk-row !flex-wrap select-none nk-ctx-target ${archivedView ? 'opacity-80' : 'cursor-pointer'}`}
              style={isSel && !archivedView ? { borderColor: 'var(--brand-gold)', background: 'var(--brand-gold-surface)' } : undefined}
              {...triggerProps(() => studentMenuItems(s, archivedView), s.name)}
              onClick={archivedView ? undefined : (e) => {
                // Name → profile; anything else on the row → select.
                // Buttons/checkbox/links keep their own behavior.
                if (e.target.closest('button, input, a, label')) return
                toggleSelect(s.id)
              }}
            >
              <span className="flex items-center gap-2 min-w-0">
                {!archivedView && (
                  <input type="checkbox" className="w-4 h-4 accent-[var(--brand-gold)] cursor-pointer" checked={isSel} onChange={() => toggleSelect(s.id)} onClick={(e) => e.stopPropagation()} aria-label={`تحديد ${s.name}`} />
                )}
                <button
                  className="bg-transparent border-0 p-0 m-0 text-right min-w-0 cursor-pointer font-[inherit] hover:underline underline-offset-4 decoration-2"
                  onClick={(e) => { e.stopPropagation(); ui.openStudentHistory(s.id) }}
                  title={isArabic ? 'فتح سجل الطالب' : 'Open student history'}
                >
                  <b className="truncate block" style={{ color: 'var(--fg)' }}>{s.name} {isSavingRow ? '…' : ''}</b>
                  <small className="block">{s.code || ''}{s.group_name ? ` · ${s.group_name}` : ''}{s.stage ? ` · ${gradeLabel(s.stage, isArabic)}` : ''}</small>
                </button>
              </span>
              {archivedView ? (
                <span className="flex flex-wrap items-center gap-1.5">
                  <span className="nk-pill nk-pill-neutral" title={s.archived_reason || ''}><Icon name="archive" size={13} style={{ marginInlineEnd: 4, verticalAlign: '-0.15em' }} />{isArabic ? 'مؤرشف' : 'Archived'}</span>
                  {s.archived_at && (
                    <small className="text-fg-subtle">{new Date(s.archived_at).toLocaleDateString(isArabic ? 'ar-EG-u-nu-latn' : 'en-GB')}</small>
                  )}
                </span>
              ) : (
                /* Points ONLY — no attendance/homework status pill here (it
                    lives in the session); warnings stay visible when present. */
                <span className="flex flex-wrap items-center gap-1.5">
                  <span className="nk-pill nk-pill-gold">{s.points || 0}</span>
                  {(s.warnings || 0) > 0 && <span className="nk-pill nk-pill-danger"><Icon name="alert-circle" size={13} style={{ marginInlineEnd: 4, verticalAlign: '-0.15em' }} />{s.warnings}</span>}
                </span>
              )}
              <span className="flex flex-wrap items-center gap-1.5 ms-auto">
                {archivedView ? (
                  (() => {
                    const busy = (ws.restoreBusyIds || new Set()).has(s.id)
                    return (
                      <button
                        className="!min-h-[2.5rem] rounded-lg px-3 py-2 text-[.7rem] font-extrabold disabled:opacity-60"
                        style={{ background: '#e7f8ee', color: '#0c6b50', border: '1px solid #b5e5d2' }}
                        disabled={busy}
                        onClick={() => ws.restoreStudents?.([s.id])}
                        aria-label={`${isArabic ? 'استرجاع' : 'Restore'} ${s.name}`}
                        title={isArabic ? `إرجاع ${s.name} لقوائم الحضور والتقارير` : `Bring ${s.name} back to attendance and reports`}
                      ><Icon name="rotate-ccw" size={13} style={{ marginInlineEnd: 4, verticalAlign: '-0.15em' }} />{busy ? (isArabic ? '… جاري' : '…') : (isArabic ? 'استرجاع' : 'Restore')}</button>
                    )
                  })()
                ) : (
                  <>
                    <button
                      className="!min-h-0 rounded-lg px-2.5 py-1.5 text-[.68rem] font-extrabold"
                      style={{ background: '#e7f8ee', color: '#0c6b50', border: '1px solid #b5e5d2' }}
                      onClick={() => sendWhatsApp(s, (ws.settings?.msg_welcome || 'مرحبًا {studentName}').replace('{studentName}', s.name))}
                      title="WhatsApp"
                    ><Icon name="phone" size={14} /></button>
                    <button
                      className="!min-h-0 rounded-lg px-2.5 py-1.5 text-[.68rem] font-extrabold"
                      style={{ background: 'var(--info-bg)', color: 'var(--info-strong)', border: '1px solid var(--info-border)' }}
                      onClick={() => openStudentQR(s)}
                      title={isArabic ? 'رابط البوابة — نسخ / إرسال / تحميل QR' : 'Portal link — copy / send / download QR'}
                    >QR</button>
                    <button className="btn-ghost !min-h-0 rounded-lg px-2.5 py-1.5 text-[.68rem] font-extrabold" onClick={() => setStudentModal({ open: true, student: s })}><Icon name="pencil" size={14} /></button>
                    <button
                      className="!min-h-0 rounded-lg px-2.5 py-1.5 text-[.68rem] font-extrabold"
                      style={{ background: 'var(--danger-bg)', color: 'var(--danger-strong)', border: '1px solid var(--danger-border)' }}
                      onClick={async () => {
                        const ok = await ui.askConfirm(`حذف الطالب ${s.name}؟ لا يمكن التراجع عن حذف سجلاته من السيرفر.`, { danger: true, confirmLabel: 'حذف' })
                        if (ok) ws.deleteStudent(s)
                      }}
                      aria-label={isArabic ? 'حذف الطالب' : 'Delete student'}
                    ><Icon name="trash" size={14} /></button>
                  </>
                )}
              </span>
            </div>
          )
        })}
        {filtered.length === 0 && (
          <p className="text-center py-8 text-sm text-fg-muted">{isArabic ? 'لا يوجد طلاب مطابقون' : 'No matching students'}</p>
        )}
      </div>

      {/* Contextual bulk toolbar (spec 22/25): renders ONLY when records are
          selected — one primary action + More menu; compact fixed bar on
          phones so the rest of the screen stays usable. */}
      {selected.size > 0 && (
        <div className="nk-bulkbar glass-card animate-slide-up" role="toolbar" aria-label={isArabic ? 'إجراءات المحددين' : 'Bulk actions'}>
          <span className="nk-pill nk-pill-gold shrink-0">{selected.size} {isArabic ? 'محدد' : 'selected'}</span>
          <button className="btn-gold rounded-xl px-3.5 py-2 text-[.72rem] font-extrabold shrink-0" disabled={busyBulk === 'assign'} onClick={() => setAssignOpen(true)}>
            <Icon name="users" size={15} style={{ marginInlineEnd: 6, verticalAlign: '-0.2em' }} />{isArabic ? 'تعيين مجموعة' : 'Assign group'}
          </button>
          <button className="btn-ghost rounded-xl px-3 py-2 text-[.72rem] font-extrabold shrink-0" onClick={bulkMessage}><Icon name="phone" size={15} style={{ marginInlineEnd: 6, verticalAlign: '-0.2em' }} />{isArabic ? 'رسالة' : 'Message'}</button>
          <button className="btn-ghost rounded-xl px-3 py-2 text-[.72rem] font-extrabold shrink-0" onClick={bulkCopyPhones}><Icon name="copy" size={15} style={{ marginInlineEnd: 6, verticalAlign: '-0.2em' }} />{isArabic ? 'نسخ الأرقام' : 'Copy phones'}</button>
          <div className="nk-menu-wrap ms-auto">
            <button className="btn-ghost rounded-xl px-3 py-2 text-[.72rem] font-extrabold shrink-0" onClick={() => setMoreOpen((o) => !o)} aria-expanded={moreOpen}>
              {isArabic ? 'المزيد' : 'More'} <Icon name="chevron-down" size={14} style={{ verticalAlign: '-0.15em' }} />
            </button>
            {moreOpen && (
              <>
                <div className="nk-menu-backdrop" onClick={() => setMoreOpen(false)} aria-hidden="true" />
                <div className="nk-menu-sheet nk-menu-sheet--up" role="menu" aria-label={isArabic ? 'المزيد من الإجراءات' : 'More actions'}>
                  <button role="menuitem" disabled={busyBulk === 'qr'} onClick={bulkQRQueue}><Icon name="smartphone" size={16} /> {isArabic ? 'إرسال روابط البوابة (QR)' : 'Send portal links (QR)'}</button>
                  {ws.callQueueEnabled && (
                    <button role="menuitem" disabled={busyBulk === 'calls'} onClick={bulkEnqueueCalls}><Icon name="phone-call" size={16} /> {isArabic ? 'إضافة المحددين لقائمة الاتصال' : 'Add selected to calling queue'}</button>
                  )}
                  <button role="menuitem" disabled={busyBulk === 'cards'} onClick={() => printCardsFor(selectedStudents)}><Icon name="printer" size={16} /> {isArabic ? 'طباعة كروت المحددين' : 'Print selected cards'}</button>
                  <button role="menuitem" className="nk-menu-danger" disabled={busyBulk === 'delete'} onClick={bulkDelete}><Icon name="trash" size={16} /> {isArabic ? 'حذف المحددين' : 'Delete selected'}</button>
                  <button role="menuitem" onClick={() => { setSelected(new Set()); setMoreOpen(false) }}><Icon name="x" size={16} /> {isArabic ? 'إلغاء التحديد' : 'Clear selection'}</button>
                </div>
              </>
            )}
          </div>
        </div>
      )}

      <StudentModal
        open={studentModal.open}
        student={studentModal.student}
        groups={ws.groups}
        groupMeta={ws.groupMeta}
        students={ws.students}
        multiGroup={ws.multiGroupEnabled}
        parentPhoneEnabled={ws.parentPhoneEnabled}
        onClose={() => setStudentModal({ open: false, student: null })}
        onSave={async (form) => {
          const result = await ws.saveStudent(form, studentModal.student)
          if (result?.ok) {
            setStudentModal({ open: false, student: null })
          }
        }}
        isSaving={wsMeta.isSaving}
      />

      <StudentQRModal
        open={qrModal.open}
        student={qrModal.student}
        template={ws.settings?.qr_message_template || ''}
        onClose={() => setQrModal({ open: false, student: null })}
        showToast={ws.showToast}
      />

      {/* Assign-group modal (spec 2/3): only stage-compatible groups are
          offered; the confirm shows the exact consequence. */}
      {assignOpen && (
        <AssignGroupModal
          count={selected.size}
          groups={ws.groups}
          groupMeta={ws.groupMeta}
          currentStages={selectedStudents.map((s) => s.stage).filter(Boolean)}
          onClose={() => setAssignOpen(false)}
          onPick={bulkAssignGroup}
        />
      )}

      {bulkAddOpen && <BulkAddModal onClose={() => setBulkAddOpen(false)} />}

      {/* Custom message to the SELECTED students (owner request) */}
      {customComposer && (
        <CustomMessageModal
          open
          onClose={() => setCustomComposer(null)}
          students={customComposer}
          settings={ws.settings}
          onSend={(items) => { setCustomComposer(null); ui.startQueue(items) }}
        />
      )}

      {/* QR cards print modal (Task 68): FRONT/BACK gradient cards, four
          selectable styles — all students + simple blank stock. */}
      {cardsPrintOpen && (
        <CardsPrintModal
          isArabic={isArabic}
          studentCount={ws.students.length}
          placeholderCount={placeholderCount}
          setPlaceholderCount={setPlaceholderCount}
          cardStyle={cardStyle}
          setCardStyle={changeCardStyle}
          busy={busyBulk === 'cards' || busyBulk === 'placeholders'}
          onClose={() => setCardsPrintOpen(false)}
          onPrintAll={() => printCardsFor(ws.students)}
          onPrintPlaceholders={() => printCardsFor(null, { placeholders: placeholderCount })}
        />
      )}

      {/* Task 65 — قائمة السياق (right-click / long-press) لصفوف الطلاب */}
      {contextMenu}
    </div>
  )
}

// ─────────────────────────────────────────────────────────────────────────────
// ASSIGN GROUP modal — groups are filtered to stage-compatible options and the
// consequence (stage realignment count) is stated before applying (spec 2).
// ─────────────────────────────────────────────────────────────────────────────
function AssignGroupModal({ count, groups, groupMeta, currentStages, onClose, onPick }) {
  const [groupName, setGroupName] = useState('')
  const meta = groupMeta || {}
  // Majority category of the selection drives the compatibility filter.
  const counts = {}
  for (const st of currentStages) {
    const cat = stageCategoryOf(st)
    if (cat) counts[cat] = (counts[cat] || 0) + 1
  }
  const majority = Object.entries(counts).sort((a, b) => b[1] - a[1])[0]?.[0] || ''
  const compatible = (groups || []).filter((g) => !majority || !meta[g]?.stage || stageCategoryOf(meta[g]?.stage) === majority)
  const rest = (groups || []).filter((g) => !compatible.includes(g))
  return (
    <div className="fixed inset-0 z-[86] flex items-center justify-center bg-black/50 p-4" onClick={onClose} role="dialog" aria-modal="true">
      <div className="glass-card w-full max-w-md p-5" onClick={(e) => e.stopPropagation()}>
        <h3 className="text-base font-extrabold m-0 mb-1">تعيين مجموعة لـ {count} طالب</h3>
        <p className="text-[.72rem] text-fg-muted mt-0 mb-3">مرحلة الطالب ستُحدَّث لتطابق مرحلة المجموعة المختارة — المجموعة هي المرجع.</p>
        <select className="glass-input rounded-xl px-3 py-2.5 text-sm w-full mb-3" value={groupName} onChange={(e) => setGroupName(e.target.value)} autoFocus>
          <option value="">اختر المجموعة...</option>
          {compatible.length > 0 && <optgroup label="متوافقة مع مرحلة المحددين">
            {compatible.map((g) => <option key={g} value={g}>{g}{meta[g]?.stage ? ` — ${meta[g].stage}` : ''}</option>)}
          </optgroup>}
          {rest.length > 0 && <optgroup label="مراحل أخرى">
            {rest.map((g) => <option key={g} value={g}>{g}{meta[g]?.stage ? ` — ${meta[g].stage}` : ''}</option>)}
          </optgroup>}
        </select>
        <div className="flex gap-2">
          <button className="btn-ghost flex-1 rounded-xl px-4 py-2.5 text-[.75rem] font-extrabold" onClick={onClose}>إلغاء</button>
          <button className="btn-gold flex-1 rounded-xl px-4 py-2.5 text-[.75rem] font-extrabold" disabled={!groupName} onClick={() => onPick(groupName)}>متابعة</button>
        </div>
      </div>
    </div>
  )
}

// ═══════════════════════════════════════════════════════════════════════════
// BULK ADD (rule 19 + spec 5–7): multi-row grid → VALIDATE ALL → REVIEW →
// SAVE ALL → RESULT SCREEN. The result screen is the spec-5 "Students Added
// Successfully" state: per-student QR/message generation (existing token/link
// architecture — no second QR system), per-student selection, copy actions,
// and explicit send into the existing WhatsApp queue. NOTHING sends without
// the teacher pressing the send button (spec 6).
// ═══════════════════════════════════════════════════════════════════════════
async function copyText(text) {
  try {
    await navigator.clipboard.writeText(text)
    return true
  } catch {
    try {
      const ta = document.createElement('textarea')
      ta.value = text
      ta.style.position = 'fixed'
      ta.style.opacity = '0'
      document.body.appendChild(ta)
      ta.select()
      const ok = document.execCommand('copy')
      ta.remove()
      return ok
    } catch { return false }
  }
}

function BulkAddModal({ onClose }) {
  const ws = useWorkspace()
  const ui = useUI()
  const { isArabic } = ws
  const [rows, setRows] = useState([
    blankRow(ws.groups[0]), blankRow(ws.groups[0]), blankRow(ws.groups[0]),
  ])
  const [step, setStep] = useState('edit') // edit | review | saving | result
  const [problems, setProblems] = useState([])
  const [result, setResult] = useState(null)
  const [created, setCreated] = useState([]) // students from the save
  const [links, setLinks] = useState({}) // id → { status: pending|ready|error, link, message }
  const [picked, setPicked] = useState(() => new Set())
  const [linkFilter, setLinkFilter] = useState('all') // all | ready | nophone

  const meta = ws.groupMeta || {}

  // ── DRAFT CHECKPOINT (migration 068) ──────────────────────────────────────
  // Bulk-entry is exactly the "significant time entering information" flow:
  // rows/step save to a SERVER checkpoint (debounced) so refresh, app-switch,
  // navigation, temporary disconnects and even logout never lose typed data.
  // On reopen the draft is restored (landed on the edit step so validation
  // re-runs); a successful save clears the checkpoint. Best-effort: without
  // migration 068 the modal behaves exactly as before.
  const draftRestoredRef = useRef(false)
  const [draftRestored, setDraftRestored] = useState(false)
  const draftDirtyRef = useRef(0)
  useEffect(() => {
    const tid = ws.effectiveTeacherId
    if (!tid) return
    let alive = true
    ;(async () => {
      const ck = await loadCheckpoint(tid, CK.BULK_ADD_DRAFT)
      if (!alive || !ck?.payload?.rows?.length) return
      const hasContent = ck.payload.rows.some((r) => String(r?.name || '').trim() || String(r?.phone || '').trim() || String(r?.parent_phone || '').trim())
      if (!hasContent) return
      setRows(ck.payload.rows.map((r) => ({ ...blankRow(ws.groups[0]), ...r })))
      setStep('edit') // re-validate on resume — review state is never blindly revived
      draftRestoredRef.current = true
      setDraftRestored(true)
    })()
    return () => { alive = false }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ws.effectiveTeacherId])
  useEffect(() => {
    const tid = ws.effectiveTeacherId
    const hasContent = rows.some((r) => String(r?.name || '').trim() || String(r?.phone || '').trim() || String(r?.parent_phone || '').trim())
    if (!tid || (!draftRestoredRef.current && !hasContent)) return
    draftDirtyRef.current += 1
    const myKey = draftDirtyRef.current
    const t = setTimeout(() => {
      if (draftDirtyRef.current !== myKey) return
      if (step === 'saving' || step === 'result') return
      saveCheckpoint(tid, CK.BULK_ADD_DRAFT, { rows, step }, { position: 0 })
    }, 700)
    return () => clearTimeout(t)
  }, [rows, step, ws.effectiveTeacherId])

  const setRow = (i, patch) => setRows((prev) => prev.map((r, j) => (j === i ? { ...r, ...patch } : r)))
  const addRow = () => setRows((prev) => [...prev, blankRow(ws.groups[0])])
  const removeRow = (i) => setRows((prev) => prev.filter((_, j) => j !== i))

  function blankRow(defaultGroup) {
    // parent_phone (migration 068): optional guardian number — the row is
    // valid with EITHER number; validation enforces "at least one".
    return { name: '', phone: '', parent_phone: '', stage: '', group: defaultGroup || '' }
  }

  // Row-level group change inherits the group's stage (spec 2) and row stage
  // change filters the group options (spec 3) — same rules as StudentModal.
  const setRowGroup = (i, groupName) => {
    const groupStage = meta[groupName]?.stage || ''
    setRow(i, groupStage ? { group: groupName, stage: groupStage } : { group: groupName })
  }
  const setRowStage = (i, stage) => {
    const row = rows[i]
    const compatible = !row.group || isStageCompatible(stage, meta[row.group]?.stage)
    setRow(i, compatible ? { stage } : { stage, group: '' })
  }

  const groupsForStage = (stage) => (ws.groups || []).filter((g) => isStageCompatible(stage, meta[g]?.stage))

  const filled = rows.filter((r) => String(r.name || '').trim() || String(r.phone || '').trim())

  // 44k: problems carry severity — only real errors block the review/save
  // step; duplicate guardian-phone warnings are shown in amber but the
  // teacher can proceed (siblings share one guardian's number).
  const errorProblems = problems.filter((p) => p.severity !== 'warning')
  const warningProblems = problems.filter((p) => p.severity === 'warning')

  const validateAll = () => {
    if (filled.length === 0) { setProblems([{ index: -1, reason: isArabic ? 'أدخل طالبًا واحدًا على الأقل' : 'Enter at least one student' }]); return }
    // PURE validation — nothing is written until "Save all".
    const found = ws.validateBulkRows(filled)
    setProblems(found)
    const errors = found.filter((p) => p.severity !== 'warning')
    if (!errors.length) setStep('review')
  }

  const saveAll = async () => {
    setStep('saving')
    const res = await ws.bulkAddStudents(filled, () => {})
    if (res.ok) {
      clearCheckpoint(ws.effectiveTeacherId, CK.BULK_ADD_DRAFT) // draft done — checkpoint goes away
      setResult(res)
      setCreated(res.students || [])
      setPicked(new Set((res.students || []).map((s) => s.id)))
      setStep('result')
      generateLinks(res.students || [])
    } else {
      setProblems(res.problems || [])
      setStep('edit')
    }
  }

  // Generate portal links/messages for the created students (spec 5) —
  // sequential with a small concurrency window; failures stay per-row
  // retryable, one bad token never blocks the rest (spec 24 partial failure).
  const generateLinks = async (students) => {
    const template = ws.settings?.qr_message_template || ''
    setLinks(Object.fromEntries(students.filter((s) => resolveContactPhone(s)).map((s) => [s.id, { status: 'pending', link: '', message: '' }])))
    const queue = students.filter((s) => resolveContactPhone(s))
    const worker = async () => {
      while (queue.length) {
        const s = queue.shift()
        try {
          const token = await getOrCreateStudentToken(s.id)
          if (!token) throw new Error('no token')
          const link = buildStudentQRLink(token)
          const message = buildQRMessage(s.name, link, template)
          setLinks((prev) => ({ ...prev, [s.id]: { status: 'ready', link, message } }))
        } catch {
          setLinks((prev) => ({ ...prev, [s.id]: { status: 'error', link: '', message: '' } }))
        }
      }
    }
    await Promise.all([worker(), worker()])
  }

  const retryLink = async (s) => {
    setLinks((prev) => ({ ...prev, [s.id]: { status: 'pending', link: '', message: '' } }))
    try {
      const token = await getOrCreateStudentToken(s.id)
      if (!token) throw new Error('no token')
      const link = buildStudentQRLink(token)
      const message = buildQRMessage(s.name, link, ws.settings?.qr_message_template || '')
      setLinks((prev) => ({ ...prev, [s.id]: { status: 'ready', link, message } }))
    } catch {
      setLinks((prev) => ({ ...prev, [s.id]: { status: 'error', link: '', message: '' } }))
    }
  }

  const visibleCreated = created.filter((s) => {
    if (linkFilter === 'ready') return links[s.id]?.status === 'ready'
    if (linkFilter === 'nophone') return !resolveContactPhone(s)
    return true
  })

  const readyCount = created.filter((s) => links[s.id]?.status === 'ready').length
  const pickedReady = created.filter((s) => picked.has(s.id) && links[s.id]?.status === 'ready')

  const togglePicked = (id) => setPicked((prev) => {
    const n = new Set(prev)
    if (n.has(id)) n.delete(id); else n.add(id)
    return n
  })

  const sendSelected = () => {
    if (!pickedReady.length) { ws.showToast?.(isArabic ? 'لا يوجد رسائل جاهزة للمحددين' : 'No ready messages for the selection', 'error'); return }
    const items = pickedReady.map((s) => ({ key: s.id, kind: 'qr_link', student: s, phone: resolveContactPhone(s)?.phone || '', contactKind: resolveContactPhone(s)?.kind || 'auto', message: links[s.id].message, qrUrl: links[s.id].link, template: ws.settings?.qr_message_template || '' }))
    ui.startQueue(items)
    onClose()
  }

  const copySelected = async () => {
    const targets = created.filter((s) => picked.has(s.id) && (links[s.id]?.status === 'ready' || resolveContactPhone(s)))
    const text = targets.map((s) => {
      const msg = links[s.id]?.message
      if (msg) return `${s.name}\n${msg}`
      return `${s.name}\n${(ws.settings?.msg_welcome || 'مرحبًا {studentName}').replace('{studentName}', s.name)}`
    }).join('\n\n———\n\n')
    const ok = await copyText(text)
    ws.showToast?.(ok ? (isArabic ? `تم نسخ رسائل ${targets.length} طالب` : `Copied ${targets.length} messages`) : (isArabic ? 'تعذر النسخ' : 'Copy failed'), ok ? 'success' : 'error')
  }

  // Red = blocking errors (fix before saving). Amber = guardian-phone
  // duplicates — informational only, saving is allowed (44k).
  const problemsList = (list, kind = 'error') => kind === 'error' ? (
    <div className="nk-notice mb-3" style={{ background: 'var(--danger-bg)', borderColor: 'var(--danger-border)', color: 'var(--danger-strong)' }}>
      <b className="block mb-1">{isArabic ? 'أخطاء يجب إصلاحها قبل الحفظ:' : 'Fix before saving:'}</b>
      <ul className="list-disc ps-5 m-0">
        {list.map((p, i) => <li key={i}>{p.index >= 0 ? `${isArabic ? 'صف' : 'Row'} ${p.index + 1}: ` : ''}{p.reason}{p.label ? ` (${p.label})` : ''}</li>)}
      </ul>
    </div>
  ) : (
    <div className="nk-notice mb-3" style={{ background: 'var(--warn-bg, rgba(245,158,11,.12))', borderColor: 'var(--warn-border, rgba(245,158,11,.35))', color: 'var(--warn-strong, #b45309)' }}>
      <b className="block mb-1">{isArabic ? `تنبيهات — يُسمح بالحفظ (${list.length}):` : `Warnings — saving is allowed (${list.length}):`}</b>
      <ul className="list-disc ps-5 m-0">
        {list.map((p, i) => <li key={i}>{p.index >= 0 ? `${isArabic ? 'صف' : 'Row'} ${p.index + 1}: ` : ''}{p.reason}{p.label ? ` (${p.label})` : ''}</li>)}
      </ul>
      <span className="text-[.66rem] block mt-1">{isArabic ? 'تكرار رقم ولي الأمر طبيعي بين الأخوة — سيتم تسجيلهم عادي وسيصلك تنبيه بعد الحفظ.' : 'Sharing a guardian phone is normal for siblings — rows are saved normally and a note is shown after saving.'}</span>
    </div>
  )

  // ── RESULT SCREEN (spec 5–7) ───────────────────────────────────────────────
  if (step === 'result' && result) {
    return (
      <div className="fixed inset-0 z-[85] flex items-start justify-center bg-black/50 p-3 sm:p-6 overflow-y-auto" onClick={onClose} role="dialog" aria-modal="true">
        <div className="glass-card w-full max-w-2xl p-5 my-4" onClick={(e) => e.stopPropagation()}>
          <div className="text-center mb-4">
            <div className="mb-1 flex justify-center" aria-hidden="true"><Icon name="sparkles" size={30} style={{ color: 'var(--brand-gold, #B8860B)' }} /></div>
            <h3 className="text-base font-black m-0">{isArabic ? 'تمت إضافة الطلاب بنجاح' : 'Students added successfully'}</h3>
            <p className="text-[.74rem] text-fg-muted m-0 mt-1">{isArabic ? `تمت إضافة ${created.length} طالب. جهّز رسائل الدخول وأرسلها للمحدد — لن يُرسل شيء تلقائيًا.` : `${created.length} students added. Prepare the access messages and send to your selection — nothing sends automatically.`}</p>
          </div>

          <div className="nk-att-chips mb-2">
            {[
              ['all', isArabic ? `الكل (${created.length})` : `All (${created.length})`],
              ['ready', isArabic ? `جاهزة للإرسال (${readyCount})` : `Ready (${readyCount})`],
              ['nophone', isArabic ? `لا يوجد رقم (${created.filter((s) => !resolveContactPhone(s)).length})` : `No phone (${created.filter((s) => !resolveContactPhone(s)).length})`],
            ].map(([key, label]) => (
              <button key={key} onClick={() => setLinkFilter(key)} aria-pressed={linkFilter === key} className={linkFilter === key ? 'nk-att-chip nk-att-chip--on' : 'nk-att-chip'}>
                {label}
              </button>
            ))}
            <button className="nk-att-chip" onClick={() => setPicked(new Set(visibleCreated.filter((s) => links[s.id]?.status === 'ready' || resolveContactPhone(s)).map((s) => s.id)))}>
              <Icon name="square" size={15} style={{ marginInlineEnd: 6, verticalAlign: '-0.2em' }} />
              {isArabic ? 'تحديد الظاهرين' : 'Select visible'}
            </button>
          </div>

          <div className="grid gap-1.5 max-h-[44vh] overflow-y-auto mb-3">
            {visibleCreated.map((s) => {
              const link = links[s.id]
              const hasPhone = isValidPhone(s.phone)
              const isPicked = picked.has(s.id)
              return (
                <div key={s.id} className="nk-att-row" style={isPicked && hasPhone ? { borderColor: 'var(--brand-gold)', background: 'var(--brand-gold-surface)' } : undefined}>
                  <span className="nk-att-row__name">
                    <b className="truncate">
                      <input
                        type="checkbox"
                        className="w-4 h-4 accent-[var(--brand-gold)] cursor-pointer me-2 align-middle"
                        checked={isPicked && hasPhone}
                        disabled={!hasPhone}
                        onChange={() => togglePicked(s.id)}
                      />
                      {s.name}
                    </b>
                    <small className="truncate">
                      {hasPhone ? `+${normalizeEgyptianPhone(s.phone)} · ${s.group_name || ''}${s.stage ? ` · ${gradeLabel(s.stage, isArabic)}` : ''}` : (isArabic ? 'لا يوجد رقم واتساب صحيح' : 'No valid WhatsApp phone')}
                    </small>
                  </span>
                  <span className="flex items-center gap-1.5 shrink-0">
                    {!hasPhone && <span className="nk-pill nk-pill-neutral">—</span>}
                    {hasPhone && link?.status === 'pending' && <span className="nk-pill nk-pill-neutral">… {isArabic ? 'جاري التجهيز' : 'Preparing'}</span>}
                    {hasPhone && link?.status === 'ready' && <span className="nk-pill nk-pill-live"><Icon name="check" size={13} style={{ marginInlineEnd: 4, verticalAlign: '-0.15em' }} />{isArabic ? 'جاهزة' : 'Ready'}</span>}
                    {hasPhone && link?.status === 'error' && (
                      <button className="btn-ghost !min-h-0 rounded-lg px-2.5 py-1.5 text-[.64rem] font-extrabold" onClick={() => retryLink(s)}>
                        <Icon name="rotate-ccw" size={13} style={{ marginInlineEnd: 4, verticalAlign: '-0.15em' }} />{isArabic ? 'إعادة المحاولة' : 'Retry'}
                      </button>
                    )}
                    {link?.status === 'ready' && (
                      <button
                        className="btn-ghost !min-h-0 rounded-lg px-2.5 py-1.5 text-[.64rem] font-extrabold"
                        onClick={async () => { const ok = await copyText(link.message); ws.showToast?.(ok ? 'تم نسخ الرسالة' : 'تعذر النسخ', ok ? 'success' : 'error') }}
                        title={isArabic ? 'نسخ الرسالة' : 'Copy message'}
                      ><Icon name="copy" size={14} /></button>
                    )}
                  </span>
                </div>
              )
            })}
          </div>

          {/* Message preview for the first ready student (context, spec 6) */}
          {pickedReady[0] && links[pickedReady[0].id]?.message && (
            <div className="rounded-xl p-3 mb-3 text-[.72rem] leading-6 whitespace-pre-line" style={{ background: 'var(--surface-container-high)', border: '1px solid var(--surface-border)' }}>
              <b className="block mb-1 text-[.68rem] text-fg-muted">{isArabic ? `معاينة رسالة ${pickedReady[0].name}:` : `Preview — ${pickedReady[0].name}:`}</b>
              {links[pickedReady[0].id].message}
            </div>
          )}

          <div className="flex flex-wrap gap-2 pt-3" style={{ borderTop: '1px solid var(--surface-border)' }}>
            <button className="btn-gold action-button !min-h-[3rem]" disabled={pickedReady.length === 0} onClick={sendSelected}>
              <Icon name="phone" size={15} style={{ marginInlineEnd: 6, verticalAlign: '-0.2em' }} />{isArabic ? `إرسال إلى المحدد (${pickedReady.length})` : `Send to selected (${pickedReady.length})`}
            </button>
            <button className="btn-ghost action-button !min-h-[3rem]" onClick={copySelected}>
              <Icon name="copy" size={15} style={{ marginInlineEnd: 6, verticalAlign: '-0.2em' }} />{isArabic ? 'نسخ الرسائل' : 'Copy messages'}
            </button>
            <button className="btn-ghost action-button !min-h-[3rem] ms-auto" onClick={onClose}>
              {isArabic ? 'عدم الإرسال الآن' : "Don't send now"}
            </button>
          </div>
          <p className="text-[.66rem] text-fg-muted m-0 mt-2">
            {isArabic ? 'الإرسال يفتح واتساب لكل طالب على حدة عبر قائمة الإرسال المعتادة — نفس نظام QR الحالي.' : 'Sending opens WhatsApp per student via the usual queue — the same existing QR system.'}
          </p>
        </div>
      </div>
    )
  }

  return (
    <div className="fixed inset-0 z-[85] flex items-start justify-center bg-black/50 p-3 sm:p-6 overflow-y-auto" onClick={onClose} role="dialog" aria-modal="true">
      <div className="glass-card w-full max-w-2xl p-5 my-4" onClick={(e) => e.stopPropagation()}>
        <div className="flex items-center justify-between gap-2 mb-1">
          <h3 className="text-base font-extrabold m-0">{isArabic ? 'إضافة طلاب دفعة واحدة' : 'Bulk add students'}</h3>
          <button className="btn-ghost rounded-lg px-3 py-1.5 text-[.72rem] font-extrabold" onClick={onClose} aria-label={isArabic ? 'إغلاق' : 'Close'}><Icon name="x" size={15} /></button>
        </div>
        <p className="text-[.7rem] text-fg-muted mt-0 mb-4">
          {step === 'edit' && (isArabic ? 'أدخل الطلاب في صفوف سريعة، ثم تحقق من الكل ← راجع ← احفظ الجميع مرة واحدة. اختيار المجموعة يحدد المرحلة تلقائيًا.' : 'Enter students in fast rows, then validate all → review → save all at once. Picking a group sets the stage automatically.')}
          {step === 'review' && (isArabic ? (warningProblems.length ? 'الصفوف جاهزة للحفظ — راجع التنبيهات ثم اضغط حفظ الجميع.' : 'كل الصفوف صحيحة — اضغط حفظ الجميع للإضافة دفعة واحدة.') : (warningProblems.length ? 'Rows are ready — review the warnings, then save all.' : 'All rows valid — save all at once.'))}
        </p>

        {step === 'edit' && errorProblems.length > 0 && problemsList(errorProblems, 'error')}
        {warningProblems.length > 0 && problemsList(warningProblems, 'warning')}
        {draftRestored && step === 'edit' && (
          <div className="nk-notice mb-3" role="status" style={{ background: 'var(--info-bg, rgba(37,99,235,.1))', borderColor: 'var(--info-border, rgba(37,99,235,.35))', color: 'var(--info-strong, #2563eb)' }}>
            {isArabic ? 'استأنفنا مسودتك السابقة من نقطة الحفظ — كمّل من حيث وقفت ✓' : 'Your previous draft was restored — continue where you left off ✓'}
          </div>
        )}

        {step !== 'saving' && rows.map((row, i) => {
          const compatible = groupsForStage(row.stage)
          const rest = (ws.groups || []).filter((g) => !compatible.includes(g))
          return (
            <div key={i} className={`grid grid-cols-2 gap-2 mb-2 items-center ${ws.parentPhoneEnabled ? 'sm:grid-cols-[1.4fr_1fr_1fr_1fr_1fr_auto]' : 'sm:grid-cols-[1.4fr_1fr_1fr_1fr_auto]'}`}>
              {/* Mobile: name takes the full row, then phone+stage / group+✕ pair up —
                  no orphaned half-width remove button (390px-safe). */}
              <input disabled={step === 'review'} className="glass-input rounded-xl px-3 py-2 text-sm col-span-2 sm:col-span-1" placeholder={isArabic ? `اسم الطالب ${i + 1}` : `Name ${i + 1}`} value={row.name} onChange={(e) => setRow(i, { name: e.target.value })} />
              <input dir="ltr" disabled={step === 'review'} className="glass-input rounded-xl px-3 py-2 text-sm" placeholder={isArabic ? 'هاتف الطالب' : 'Student phone'} value={row.phone} onChange={(e) => setRow(i, { phone: e.target.value })} />
              {ws.parentPhoneEnabled && (
                <input dir="ltr" disabled={step === 'review'} className="glass-input rounded-xl px-3 py-2 text-sm" placeholder={isArabic ? 'ولي الأمر' : 'Guardian'} value={row.parent_phone} onChange={(e) => setRow(i, { parent_phone: e.target.value })} />
              )}
              {/* Full-grade stage select (spec 1) — same canonical values as
                  single-add, not the bare category words. */}
              <select disabled={step === 'review'} className="glass-input rounded-xl px-2 py-2 text-[.72rem]" value={row.stage} onChange={(e) => setRowStage(i, e.target.value)}>
                <option value="">{isArabic ? 'المرحلة' : 'Stage'}</option>
                {Object.entries(GRADES_BY_STAGE).map(([category, grades]) => (
                  <optgroup key={category} label={stageCategoryLabel(category, isArabic)}>
                    {grades.map((g) => <option key={g} value={g}>{gradeLabel(g, isArabic)}</option>)}
                  </optgroup>
                ))}
              </select>
              <select disabled={step === 'review'} className="glass-input rounded-xl px-2 py-2 text-[.72rem]" value={row.group} onChange={(e) => setRowGroup(i, e.target.value)} title={isArabic ? 'المجموعة تحدد المرحلة' : 'The group determines the stage'}>
                <option value="">{isArabic ? 'المجموعة' : 'Group'}</option>
                {compatible.length > 0 && <optgroup label={isArabic ? 'متوافقة' : 'Compatible'}>
                  {compatible.map((g) => <option key={g} value={g}>{g}</option>)}
                </optgroup>}
                {rest.length > 0 && <optgroup label={isArabic ? 'مراحل أخرى' : 'Other stages'}>
                  {rest.map((g) => <option key={g} value={g}>{g}</option>)}
                </optgroup>}
              </select>
              <button disabled={step === 'review'} className="btn-ghost rounded-lg px-2.5 py-2 text-[.7rem] font-extrabold" onClick={() => removeRow(i)} aria-label={isArabic ? 'حذف الصف' : 'Remove row'}><Icon name="x" size={14} /></button>
            </div>
          )
        })}
        {step === 'saving' && <p className="text-center py-8 font-extrabold" style={{ color: 'var(--brand-gold)' }}>{isArabic ? 'جاري حفظ الجميع...' : 'Saving all...'}</p>}

        {step !== 'saving' && (
          <>
            <button className="btn-ghost rounded-xl px-4 py-2.5 text-[.75rem] font-extrabold mt-2" onClick={addRow}>
              <Icon name="plus" size={16} /> {isArabic ? 'أضف صفًا آخر' : 'Add another'}
            </button>
            <div className="flex flex-wrap gap-2 mt-5 pt-4" style={{ borderTop: '1px solid var(--surface-border)' }}>
              {step === 'edit' && (
                <button className="btn-navy action-button !min-h-[3rem]" onClick={validateAll}>
                  <Icon name="check" size={15} style={{ marginInlineEnd: 6, verticalAlign: '-0.2em' }} />{isArabic ? `تحقق من الكل (${filled.length})` : `Validate all (${filled.length})`}
                </button>
              )}
              {step === 'review' && (
                <button className="btn-gold action-button !min-h-[3rem]" onClick={saveAll}>
                  <Icon name="save" size={15} style={{ marginInlineEnd: 6, verticalAlign: '-0.2em' }} />{isArabic ? `احفظ الجميع (${filled.length})` : `Save all (${filled.length})`}
                </button>
              )}
              {step === 'review' && (
                <button className="btn-ghost action-button !min-h-[3rem]" onClick={() => setStep('edit')}>{isArabic ? 'رجوع للتعديل' : 'Back to edit'}</button>
              )}
            </div>
          </>
        )}
      </div>
    </div>
  )
}

// ─────────────────────────────────────────────────────────────────────────────
// QR CARDS PRINT modal (Task 68) — Visa-style student cards: one live card
// per student (portal QR + F-code), or blank placeholder stock for centers
// that haven't added students yet. 8 cards per A4 page, dashed cut guides.
// ─────────────────────────────────────────────────────────────────────────────
function CardsPrintModal({ isArabic, studentCount, placeholderCount, setPlaceholderCount, cardStyle, setCardStyle, busy, onClose, onPrintAll, onPrintPlaceholders }) {
  // 🎴 note #27-6: three gradient faces — Youssef picks; the choice drives
  // every print path and persists on this device.
  const styles = Object.values(CARD_STYLES)
  return (
    <div className="fixed inset-0 z-[86] flex items-center justify-center bg-black/50 p-4" onClick={busy ? undefined : onClose} role="dialog" aria-modal="true">
      <div className="glass-card w-full max-w-md p-5" onClick={(e) => e.stopPropagation()}>
        <h3 className="text-base font-extrabold m-0 mb-1"><Icon name="credit-card" size={18} style={{ verticalAlign: '-0.25em' }} /> {isArabic ? 'طباعة كروت الطلاب' : 'Print student QR cards'}</h3>
        <p className="text-[.72rem] text-fg-muted mt-0 mb-3 leading-relaxed">
          {isArabic
            ? 'كل كرت مطبوع بوجهين: الوجه الأمامي (اللوجو + اسم الطالب وكوده ومرحلته) والخلفي (QR الحضور). كل صفحة وجوه (8 كروت) تتبعها مباشرة صفحة الظهر لنفس الكروت — اطبع على الوجهين بقلب على الحافة الطويلة فيقع كل ظهر خلف وجهه بالظبط، ثم قص على الخطوط.'
            : 'Every card has two faces: FRONT (logo + student name, code, stage) and BACK (attendance QR). Each page of fronts (8 cards) is followed by the backs page OF THOSE SAME cards — print double-sided flipping on the long edge and every back lands exactly behind its front, then cut on the dashed lines.'}
        </p>
        <div className="rounded-xl p-3 mb-3" style={{ background: 'var(--surface-container, rgba(20,45,98,.06))', border: '1px solid var(--surface-border)' }}>
          <p className="text-[.78rem] font-extrabold m-0 mb-2">{isArabic ? 'شكل الكرت' : 'Card style'}</p>
          <div className="grid grid-cols-5 gap-2">
            {styles.map((s) => {
              const active = s.id === cardStyle
              return (
                <button
                  key={s.id}
                  onClick={() => setCardStyle(s.id)}
                  disabled={busy}
                  className={`rounded-xl px-2 py-2 text-center transition-transform ${active ? 'ring-2 ring-offset-1' : ''}`}
                  style={{
                    background: `linear-gradient(135deg, ${s.swatch[0]}, ${s.swatch[1]})`,
                    outline: active ? '2px solid var(--brand-gold, #C9971C)' : 'none',
                    border: '1px solid var(--surface-border)',
                  }}
                  aria-pressed={active}
                  title={s.label}
                >
                  <span className="block text-[.62rem] font-bold" style={{ color: s.id === 'ivory-gold' ? '#0B1F3A' : '#fff' }}>{s.label.split('—')[0].trim()}</span>
                </button>
              )
            })}
          </div>
        </div>
        <div className="rounded-xl p-3 mb-3" style={{ background: 'var(--surface-container, rgba(20,45,98,.06))', border: '1px solid var(--surface-border)' }}>
          <p className="text-[.78rem] font-extrabold m-0 mb-2">
            {isArabic ? `كروت الطلاب الحاليين (${studentCount})` : `Current students (${studentCount})`}
          </p>
          <button className="btn-navy w-full rounded-xl px-4 py-2.5 text-[.75rem] font-extrabold" disabled={busy || studentCount === 0} onClick={onPrintAll}>
            {busy ? '… ' : <Icon name="printer" size={16} style={{ verticalAlign: '-0.25em', marginInlineEnd: 4 }} />}{isArabic ? (studentCount ? `طباعة كروت كل الطلاب (${studentCount})` : 'لا يوجد طلاب بعد') : (studentCount ? `Print all student cards (${studentCount})` : 'No students yet')}
          </button>
        </div>
        <div className="rounded-xl p-3" style={{ background: 'var(--surface-container, rgba(20,45,98,.06))', border: '1px solid var(--surface-border)' }}>
          <p className="text-[.78rem] font-extrabold m-0 mb-2">
            {isArabic ? 'كروت جاهزة (قبل تسجيل الطلاب)' : 'Blank stock (before students exist)'}
          </p>
          <select
            className="glass-input rounded-xl px-3 py-2.5 text-[.78rem] w-full mb-2"
            value={placeholderCount}
            onChange={(e) => setPlaceholderCount(Number(e.target.value))}
            aria-label={isArabic ? 'عدد الكروت الفارغة' : 'Number of blank cards'}
          >
            {[8, 16, 24, 32, 40].map((n) => (
              <option key={n} value={n}>{isArabic ? `${n} كرت (${n / 8} ${n / 8 === 1 ? 'صفحة' : 'صفحات'})` : `${n} cards (${n / 8} page${n / 8 > 1 ? 's' : ''})`}</option>
            ))}
          </select>
          <button className="btn-gold w-full rounded-xl px-4 py-2.5 text-[.75rem] font-extrabold" disabled={busy} onClick={onPrintPlaceholders}>
            {busy ? '… ' : <Icon name="printer" size={16} style={{ verticalAlign: '-0.25em', marginInlineEnd: 4 }} />}{isArabic ? `طباعة ${placeholderCount} كرت فارغ` : `Print ${placeholderCount} blank cards`}
          </button>
          <p className="text-[.66rem] text-fg-muted mt-2 mb-0">
            {isArabic ? 'كرت فارغ بنفس التصميم — خطوط للكتابة ومربع QR باهت. كرت الطالب الرسمي (بالاسم والكود والـ QR) بيتطبع من صفحة الطالب بعد التسجيل.' : 'Blank stock in the same style — write-in lines and an empty QR tile. Each student\'s real card (name, code, QR) prints from their page after enrollment.'}
          </p>
        </div>
        <div className="flex gap-2 mt-3">
          <button className="btn-ghost flex-1 rounded-xl px-4 py-2.5 text-[.75rem] font-extrabold" onClick={onClose} disabled={busy}>{isArabic ? 'إغلاق' : 'Close'}</button>
        </div>
      </div>
    </div>
  )
}
