# -*- coding: utf-8 -*-
"""Feature pass 2 (068): resolve available contact (student OR guardian phone)
in all remaining messaging/queue paths + sent-flag chip in MessageQueueModal."""
import io

ROOT = '/home/z/my-project/alnokhba/frontend/'
F = 'src/'

def rep(path, pairs):
    full = ROOT + path
    t = io.open(full, encoding='utf-8').read()
    misses = []
    for old, new in pairs:
        if old in t:
            t = t.replace(old, new)
        else:
            misses.append(old[:70])
    io.open(full, 'w', encoding='utf-8').write(t)
    print(('✓ ' if not misses else 'PARTIAL ') + path + f' ({len(pairs)-len(misses)}/{len(pairs)})')
    for m in misses:
        print('   MISS: ' + m)

# ── StudentsArea.jsx — BulkAddModal link generation / send / filters ─────────
rep(F + 'areas/StudentsArea.jsx', [
    # generateLinks: eligible = has ANY contact
    ("setLinks(Object.fromEntries(students.filter((s) => isValidPhone(s.phone)).map((s) => [s.id, { status: 'pending', link: '', message: '' }])))\n    const queue = students.filter((s) => isValidPhone(s.phone))",
     "setLinks(Object.fromEntries(students.filter((s) => resolveContactPhone(s)).map((s) => [s.id, { status: 'pending', link: '', message: '' }])))\n    const queue = students.filter((s) => resolveContactPhone(s))"),
    # sendSelected: queue item carries the RESOLVED number
    ("const items = pickedReady.map((s) => ({ key: s.id, kind: 'qr_link', student: s, phone: normalizeEgyptianPhone(s.phone), message: links[s.id].message, qrUrl: links[s.id].link, template: ws.settings?.qr_message_template || '' }))",
     "const items = pickedReady.map((s) => ({ key: s.id, kind: 'qr_link', student: s, phone: resolveContactPhone(s)?.phone || '', contactKind: resolveContactPhone(s)?.kind || 'auto', message: links[s.id].message, qrUrl: links[s.id].link, template: ws.settings?.qr_message_template || '' }))"),
    # result screen: filters + counts by ANY contact
    ("if (linkFilter === 'nophone') return !isValidPhone(s.phone)",
     "if (linkFilter === 'nophone') return !resolveContactPhone(s)"),
    ("['nophone', isArabic ? `بلا رقم صحيح (${created.filter((s) => !isValidPhone(s.phone)).length})` : `No phone (${created.filter((s) => !isValidPhone(s.phone)).length})`],",
     "['nophone', isArabic ? `بلا رقم متاح (${created.filter((s) => !resolveContactPhone(s)).length})` : `No phone (${created.filter((s) => !resolveContactPhone(s)).length})`],"),
    ("onClick={() => setPicked(new Set(visibleCreated.filter((s) => links[s.id]?.status === 'ready' || isValidPhone(s.phone)).map((s) => s.id)))}",
     "onClick={() => setPicked(new Set(visibleCreated.filter((s) => links[s.id]?.status === 'ready' || resolveContactPhone(s)).map((s) => s.id)))}"),
    # copySelected
    ("const targets = created.filter((s) => picked.has(s.id) && (links[s.id]?.status === 'ready' || isValidPhone(s.phone)))",
     "const targets = created.filter((s) => picked.has(s.id) && (links[s.id]?.status === 'ready' || resolveContactPhone(s)))"),
])

# ── ReportsArea.jsx — all three recipient builders use the resolved contact ──
rep(F + 'areas/ReportsArea.jsx', [
    # buildDailyReports
    ("      const candidates = groupStudents.map((s) => {\n        const row = attendanceMap[s.id]\n        const status = row?.status || 'لم يرصد'\n        const hasPhone = Boolean(s.phone && isValidPhone(s.phone))\n        const reportStudent = { ...s, attendance_status: row?.status || s.attendance_status, hw_status: row?.homework_status || s.hw_status }\n        return {\n          key: s.id,\n          kind: 'session_report',\n          student: reportStudent,\n          phone: hasPhone ? normalizeEgyptianPhone(s.phone) : '',",
     "      const candidates = groupStudents.map((s) => {\n        const row = attendanceMap[s.id]\n        const status = row?.status || 'لم يرصد'\n        const contact = resolveContactPhone(s)\n        const hasPhone = Boolean(contact)\n        const reportStudent = { ...s, attendance_status: row?.status || s.attendance_status, hw_status: row?.homework_status || s.hw_status }\n        return {\n          key: s.id,\n          kind: 'session_report',\n          student: reportStudent,\n          phone: hasPhone ? contact.phone : '',\n          contactKind: contact?.kind || 'auto',"),
    # QR links builder
    ("      const results = await Promise.all(\n        groupStudents.map(async (s) => {\n          const hasPhone = Boolean(s.phone && isValidPhone(s.phone))",
     "      const results = await Promise.all(\n        groupStudents.map(async (s) => {\n          const contact = resolveContactPhone(s)\n          const hasPhone = Boolean(contact)"),
    ("        if (!hasPhone) {\n          return { key: s.id, kind: 'qr_link', student: s, phone: '', message: '', qrUrl: '', template, statusLabel: '', statusType: 'none', disabled: true }\n        }",
     "        if (!hasPhone) {\n          return { key: s.id, kind: 'qr_link', student: s, phone: '', contactKind: 'auto', message: '', qrUrl: '', template, statusLabel: '', statusType: 'none', disabled: true }\n        }"),
    ("        return {\n          key: s.id, kind: 'qr_link', student: s, phone: normalizeEgyptianPhone(s.phone),\n          message, qrUrl, template, statusLabel: '', statusType: 'none', disabled: false,\n        }",
     "        return {\n          key: s.id, kind: 'qr_link', student: s, phone: contact.phone, contactKind: contact.kind,\n          message, qrUrl, template, statusLabel: '', statusType: 'none', disabled: false,\n        }"),
    # bulkWelcome
    ("  const bulkWelcome = () => {\n    const groupStudents = ws.students.filter((s) => studentInGroup(s, group))\n    const candidates = groupStudents.map((s) => {\n      const hasPhone = Boolean(s.phone && isValidPhone(s.phone))\n      return {\n        key: s.id, kind: 'welcome', student: s,\n        phone: hasPhone ? normalizeEgyptianPhone(s.phone) : '',",
     "  const bulkWelcome = () => {\n    const groupStudents = ws.students.filter((s) => studentInGroup(s, group))\n    const candidates = groupStudents.map((s) => {\n      const contact = resolveContactPhone(s)\n      const hasPhone = Boolean(contact)\n      return {\n        key: s.id, kind: 'welcome', student: s,\n        phone: hasPhone ? contact.phone : '',\n        contactKind: contact?.kind || 'auto',"),
])

# ── CustomMessageModal.jsx ────────────────────────────────────────────────────
rep(F + 'components/CustomMessageModal.jsx', [
    ("  const withPhone = useMemo(\n    () => students.filter((s) => s?.phone && isValidPhone(s.phone)),\n    [students],\n  )\n  const withoutPhone = useMemo(\n    () => students.filter((s) => !(s?.phone && isValidPhone(s.phone))),\n    [students],\n  )",
     "  // Flexible contacts (068): a student is reachable with EITHER number.\n  const withPhone = useMemo(\n    () => students.filter((s) => resolveContactPhone(s)),\n    [students],\n  )\n  const withoutPhone = useMemo(\n    () => students.filter((s) => !resolveContactPhone(s)),\n    [students],\n  )"),
    ("    onSend(withPhone.map((s) => ({\n      key: s.id,\n      kind: 'custom',\n      student: s,\n      phone: normalizeEgyptianPhone(s.phone),\n      message: interpolateCustomMessage(body, s),\n    })))",
     "    onSend(withPhone.map((s) => ({\n      key: s.id,\n      kind: 'custom',\n      student: s,\n      phone: resolveContactPhone(s)?.phone || '',\n      contactKind: resolveContactPhone(s)?.kind || 'auto',\n      message: interpolateCustomMessage(body, s),\n    })))"),
])

print('DONE feature pass 2.')
