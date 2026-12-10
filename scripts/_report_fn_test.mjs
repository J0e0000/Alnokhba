import html2canvas from '/scripts/_vendor/html2canvas.bundle.mjs'

import { jsPDF } from '/scripts/_vendor/jspdf.bundle.mjs'

const loadJsPDF = async () => jsPDF

function escapeReportHtml(value) {
  return String(value ?? '')
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll("'", '&#39;')
}

function _attendanceNarrative(status, session) {
  const value = String(status || '').toLowerCase()
  if (value.includes('حاضر') || value.includes('present')) {
    return {
      text: 'سُجّل حضور الطالب في حصة اليوم، وهذا يعكس انتظامًا جيدًا ومتابعة مباشرة للشرح.',
      recommendation: 'نوصي بالاستمرار على هذا الانتظام، ومراجعة الواجب قبل الحصة القادمة.'
    }
  }
  if (value.includes('غائب') || value.includes('absent')) {
    const video = session?.video_link ? `\nرابط شرح الحصة: ${session.video_link}` : ''
    return {
      text: `لم يُسجّل حضور الطالب في حصة اليوم. نرجو الاطلاع على سبب الغياب ومتابعة شرح الحصة حتى لا يفوته الجزء الجديد من المنهج.${video}`,
      recommendation: session?.video_link
        ? 'نوصي بمشاهدة الفيديو كاملًا، ثم حل الواجب وإرسال أي سؤال قبل الحصة القادمة.'
        : 'نوصي بمراجعة شرح الحصة والتواصل مع المدرس لمعرفة ما تم شرحه.'
    }
  }
  return {
    text: 'لم تُسجّل حالة الحضور لهذه الحصة بعد، لذلك لا يمكن تقييم الانتظام في هذا اليوم بدقة.',
    recommendation: 'نوصي بتحديث الحضور بعد انتهاء الحصة ومتابعة الواجب في موعده.'
  }
}

function _performanceNarrative(examScores = []) {
  const scores = Array.isArray(examScores) ? examScores : []
  let earned = 0
  let maximum = 0
  scores.forEach((exam) => {
    // Tolerate BOTH row shapes: raw exam rows (total_score +
    // max_score_per_section + section_scores, as stored in the exams table)
    // and the portal's simplified rows ({ total, max }) — so every caller
    // (PDF report, future WhatsApp flows) gets real grades, never the
    // "no exam result" placeholder when data actually exists.
    const earnedRaw = Number(exam.total_score ?? exam.total)
    let maxRaw = NaN
    if (exam.max_score_per_section != null && Number.isFinite(Number(exam.max_score_per_section))) {
      const sectionCount = Object.keys(exam.section_scores || {}).length || 1
      maxRaw = Number(exam.max_score_per_section) * sectionCount
    } else if (Number.isFinite(Number(exam.max))) {
      maxRaw = Number(exam.max)
    }
    if (Number.isFinite(earnedRaw) && Number.isFinite(maxRaw) && maxRaw > 0) {
      earned += earnedRaw
      maximum += maxRaw
    }
  })
  if (!maximum) return { text: 'لا توجد نتيجة امتحان مكتملة كافية للحكم على المستوى الدراسي حتى الآن.', recommendation: 'نوصي بمتابعة أول نتيجة قادمة ومراجعة نقاط القوة والاحتياج بعدها.' }
  const percentage = Math.round((earned / maximum) * 100)
  if (percentage >= 90) return { percentage, text: `بلغ متوسط نتائج الطالب ${percentage}%، وهو مستوى ممتاز يدل على فهم قوي واستعداد جيد.`, recommendation: 'نوصي بالحفاظ على نفس طريقة المذاكرة، مع الاستمرار في حل أسئلة أصعب لتطوير المستوى.' }
  if (percentage >= 75) return { percentage, text: `بلغ متوسط نتائج الطالب ${percentage}%، وهو مستوى جيد جدًا يعكس فهمًا واضحًا مع وجود مساحة بسيطة للتحسن.`, recommendation: 'نوصي بمراجعة الأخطاء بعد كل امتحان وتخصيص وقت قصير للنقاط التي حصل فيها على درجات أقل.' }
  if (percentage >= 60) return { percentage, text: `بلغ متوسط نتائج الطالب ${percentage}%، وهو مستوى جيد يحتاج إلى مزيد من التنظيم والمراجعة المنتظمة.`, recommendation: 'نوصي بتقسيم المذاكرة إلى جلسات قصيرة، ومراجعة الدروس السابقة قبل بدء الدرس الجديد.' }
  return { percentage, text: `بلغ متوسط نتائج الطالب ${percentage}%، ويحتاج المستوى إلى متابعة أقرب وخطة مراجعة أكثر انتظامًا.`, recommendation: 'نوصي بالبدء بمراجعة الأساسيات، وحل الواجب كاملًا، والتواصل مع المدرس عند ظهور أي نقطة غير واضحة.' }
}

export function getReportTemplateValues(examScores = [], student = {}, session = null, exams = null) {
  // SESSION-AWARE pick (owner: «ياخد درجة الامتحان ده، مش المتوسط ولا اخر
  // امتحان، و لو مفيش امتحان ميكتبش حاجة»): when the caller passes the exams
  // list, ONLY the exam(s) actually held in THIS session count — the student's
  // newest score among those exam ids. No exam in this session, or no score
  // for THIS student in that exam → NOTHING is reported (no leaking an
  // older/newer exam from another session, no invented numbers). Callers
  // without an exams list (PDF profile reports) keep the legacy LATEST pick.
  // LATEST-exam pick (bug fix): exam_scores rows arrive sorted created_at
  // ASCENDING (WorkspaceStore load) and realtime inserts append at the END,
  // so [0] was the OLDEST exam — the "آخر امتحان"/{examLine} bricks showed
  // the student's first-ever exam. Sort by created_at descending (stable
  // fallback to array order when created_at is missing, e.g. portal rows).
  const sessionExamIds = (session?.id && Array.isArray(exams))
    ? exams.filter((e) => e && e.lesson_session_id === session.id).map((e) => e.id)
    : null
  const pool = (Array.isArray(examScores) ? examScores : [])
    .filter((sc) => sc && (!sessionExamIds || sessionExamIds.includes(sc.exam_id)))
  const latest = pool.length > 0
    ? [...pool].sort((a, b) => new Date(b?.created_at || 0) - new Date(a?.created_at || 0))[0]
    : null
  const sections = latest ? Object.keys(latest.section_scores || {}).length || 1 : 0
  // Tolerate both exam row shapes: raw exam rows (total_score /
  // max_score_per_section / exam_title / exams relation) and the portal's
  // simplified rows ({ total, max, title }).
  const max = latest
    ? Number(latest.max_score ?? 0)
      || Number(latest.max ?? 0)
      || (Number(latest.max_score_per_section ?? latest.exams?.max_score_per_section ?? 0) * sections)
    : 0
  const score = latest ? Number(latest.total_score ?? latest.total ?? latest.score ?? 0) : 0
  const percentage = max > 0 ? Math.round((score / max) * 100) : ''
  return {
    examTitle: latest?.exam_title || latest?.exams?.title || latest?.title || '',
    examScore: latest ? score : '',
    examMaxScore: latest && max ? max : '',
    examPercentage: percentage,
    attendance: student.attendance_status || 'لم يرصد',
    homework: student.hw_status || 'لم يرصد',
    lesson: session?.lesson_topic || '',
  }
}

function _getRank(points, ranks) {
  if (!ranks || ranks.length === 0) return '—'
  let title = ranks[0].title
  for (const r of ranks) { if (points >= r.min) title = r.title }
  return title
}

function _getPosition(studentId, allStudents) {
  if (!allStudents || allStudents.length === 0) return '—'
  const sorted = [...allStudents].sort((a, b) => b.points - a.points)
  const index = sorted.findIndex((s) => s.id === studentId)
  return index !== -1 ? index + 1 : '—'
}

export function buildTextReport(student, { ranks, allStudents, session, examScores, today } = {}) {
  const s = student
  const rank = _getRank(s.points, ranks)
  const position = _getPosition(s.id, allStudents)
  const todayStr = today || new Date().toLocaleDateString('ar-EG-u-nu-latn', { year: 'numeric', month: 'long', day: 'numeric' })
  const attendance = _attendanceNarrative(s.attendance_status, session)
  const performance = _performanceNarrative(examScores)
  // Concrete latest-exam line (owner: "اتأكد إن الامتحانات والدرجات موجودة
  // فالتقرير") — falls back to '' when no exam data exists.
  const latestExam = getReportTemplateValues(examScores, s, session)
  const examLine = latestExam.examTitle && latestExam.examScore !== '' && latestExam.examMaxScore
    ? `آخر امتحان: «${latestExam.examTitle}» — درجة ${latestExam.examScore} من ${latestExam.examMaxScore}${latestExam.examPercentage !== '' ? ` (${latestExam.examPercentage}%)` : ''}.`
    : ''
  const lines = [
    `تقرير متابعة الطالب`,
    `التاريخ: ${todayStr}`,
    '',
    `ولي الأمر الكريم، نشارككم ملخص متابعة ${s.name} اليوم حتى تكون الصورة واضحة ومتكاملة.`,
    s.stage ? `المرحلة الدراسية: ${s.stage}` : '',
    s.group_name ? `المجموعة: ${s.group_name}` : '',
    '',
    `الحضور: ${attendance.text}`,
  ].filter(Boolean)
  if (session?.lesson_topic) lines.push(`درس اليوم: تم تناول موضوع «${session.lesson_topic}».`)
  if (session?.homework_text) lines.push(`الواجب: ${s.hw_status && !String(s.hw_status).includes('لم') ? `حالة الواجب الحالية هي «${s.hw_status}».` : `الواجب المطلوب هو «${session.homework_text}».`}`)
  lines.push('', `النتائج والدرجات: ${performance.text}`)
  if (examLine) lines.push(examLine)
  lines.push(`الرتبة الحالية: ${rank}، والمركز بين الطلاب: ${position === '—' ? 'غير محدد بعد' : `رقم ${position}`}.`)
  lines.push(`إجمالي النقاط: ${s.points || 0}. وعدد الإنذارات المسجلة: ${s.warnings || 0}.`)
  lines.push('', `التوصية: ${performance.recommendation}`)
  lines.push(`توصية الحضور: ${attendance.recommendation}`)
  lines.push('', 'نشكر لكم المتابعة المستمرة، ونسعد بالتعاون من أجل تقدم الطالب خطوةً بعد خطوة.')
  return lines.join('\n')
}

export async function generateStudentReportPDF(student, { isDark = false, ranks, allStudents, session, examScores, today, download = false } = {}) {
  void isDark
  try {
        const s = student
    if (!s) return { success: false }

    const rank = _getRank(s.points, ranks)
    const position = _getPosition(s.id, allStudents)
    const todayStr = today || new Date().toLocaleDateString('ar-EG-u-nu-latn', {
      year: 'numeric', month: 'long', day: 'numeric',
    })
    const examVals = getReportTemplateValues(Array.isArray(examScores) ? examScores : [], s, session)

    // Official brand palette: navy #0B1F3A / gold #C9A24B / cream #F6F1E4
    const C = {
      paper: '#FAF7EF',
      card: '#FFFFFF',
      line: '#E4DCC6',
      navy: '#0B1F3A',
      gold: '#C9A24B',
      goldDark: '#7A5B16',
      goldSoft: 'rgba(201,162,75,.16)',
      body: '#3A4356',
      muted: '#8A8471',
      green: '#0E7A4F',
      red: '#B42318',
    }
    const FONT = `font-family:'Cairo','Segoe UI',Tahoma,Arial,sans-serif;direction:rtl;`
    const PAGE_W = 794   // A4 @96dpi
    const PAGE_H = 1123
    const PAD_X = 46
    const PAD_Y = 42
    const CONTENT_W = PAGE_W - PAD_X * 2  // 702
    const CONTENT_H = PAGE_H - PAD_Y * 2  // 1039

    const chip = (label, value) => `
      <div style="background:#F6F1E4;border:1px solid ${C.line};border-radius:9px;padding:7px 14px;font-size:13px;font-weight:700;color:${C.navy};">
        <span style="color:${C.muted};font-weight:600;">${label}: </span>${escapeReportHtml(value)}
      </div>`
    const card = (extra = '') => `background:${C.card};border:1px solid ${C.line};border-radius:14px;padding:20px 24px;${extra}`

    // ── Report blocks. Each builder returns a FRESH node (pages re-run them);
    // spacing is margin-top and measured heights stay exact per block.
    const builders = []

    builders.push(() => {  // 1 — navy header band
      const el = document.createElement('div')
      el.style.cssText = `background:${C.navy};border-radius:14px;padding:22px 26px 18px;`
      el.innerHTML = `
        <div style="display:flex;align-items:flex-start;justify-content:space-between;gap:12px;">
          <div>
            <div style="font-size:30px;font-weight:900;color:${C.gold};line-height:1.15;">النخبة</div>
            <div style="font-size:12px;font-weight:600;color:rgba(255,255,255,.72);margin-top:2px;">إدارة الحصص الذكية</div>
          </div>
          <div style="background:${C.goldSoft};border:1px solid rgba(201,162,75,.45);border-radius:999px;padding:7px 16px;font-size:12px;font-weight:700;color:${C.gold};white-space:nowrap;">${escapeReportHtml(todayStr)}</div>
        </div>
        <div style="margin-top:16px;padding-top:14px;border-top:1px solid rgba(201,162,75,.35);font-size:20px;font-weight:800;color:#FFFFFF;">تقرير متابعة الطالب</div>
      `
      return el
    })

    builders.push(() => {  // 2 — identity card
      const el = document.createElement('div')
      el.style.cssText = card('margin-top:16px;')
      const chips = [
        s.code ? chip('الكود', s.code) : '',
        s.stage ? chip('المرحلة', s.stage) : '',
        s.group_name ? chip('المجموعة', s.group_name) : '',
      ].filter(Boolean).join('')
      el.innerHTML = `
        <div style="font-size:24px;font-weight:800;color:${C.navy};line-height:1.3;">${escapeReportHtml(s.name)}</div>
        ${chips ? `<div style="display:flex;flex-wrap:wrap;gap:8px;margin-top:12px;">${chips}</div>` : ''}
      `
      return el
    })

    builders.push(() => {  // 3 — stats grid 3×2, color-coded values
      const attendance = String(s.attendance_status || 'لم يرصد')
      const attColor = attendance.includes('حاضر') ? C.green : attendance.includes('غائب') ? C.red : C.navy
      const warnings = Number(s.warnings || 0)
      const cells = [
        { label: 'الرتبة', value: rank || '—', color: C.navy },
        { label: 'المركز', value: position === '—' ? '—' : `#${position}`, color: C.navy },
        { label: 'إجمالي النقاط', value: String(s.points ?? 0), color: C.navy },
        { label: 'الإنذارات', value: String(warnings), color: warnings > 0 ? C.red : C.navy },
        { label: 'الحضور', value: attendance, color: attColor },
        { label: 'الواجب', value: String(s.hw_status || 'لم يرصد'), color: C.navy },
      ]
      const el = document.createElement('div')
      el.style.cssText = 'margin-top:16px;'
      el.innerHTML = `<div style="display:grid;grid-template-columns:repeat(3,1fr);gap:12px;">
        ${cells.map((c) => `
          <div style="background:${C.card};border:1px solid ${C.line};border-radius:12px;padding:14px 8px;text-align:center;">
            <div style="font-size:12px;font-weight:600;color:${C.muted};">${c.label}</div>
            <div style="font-size:17px;font-weight:800;color:${c.color};margin-top:6px;line-height:1.35;">${escapeReportHtml(c.value)}</div>
          </div>`).join('')}
      </div>`
      return el
    })

    if (examVals.examTitle && examVals.examScore !== '' && examVals.examMaxScore) {
      builders.push(() => {  // 4 — latest exam result (gold side bar)
        const el = document.createElement('div')
        el.style.cssText = card('margin-top:16px;border-right:4px solid ' + C.gold + ';')
        el.innerHTML = `
          <div style="font-size:15px;font-weight:800;color:${C.navy};">آخر نتيجة امتحان</div>
          <div style="display:flex;align-items:center;justify-content:space-between;gap:12px;margin-top:10px;flex-wrap:wrap;">
            <div style="font-size:15px;font-weight:700;color:${C.body};">${escapeReportHtml(examVals.examTitle)}</div>
            <div style="display:flex;align-items:baseline;gap:10px;">
              <div style="font-size:24px;font-weight:900;color:${C.navy};">${escapeReportHtml(String(examVals.examScore))} <span style="font-size:14px;font-weight:700;color:${C.muted};">من ${escapeReportHtml(String(examVals.examMaxScore))}</span></div>
              ${examVals.examPercentage !== '' ? `<div style="background:${C.goldSoft};color:${C.goldDark};border-radius:999px;padding:5px 14px;font-size:14px;font-weight:800;">${escapeReportHtml(String(examVals.examPercentage))}%</div>` : ''}
            </div>
          </div>
        `
        return el
      })
    }

    if (session && (session.group_name || session.lesson_topic || session.homework_text)) {
      builders.push(() => {  // 5 — session card
        const el = document.createElement('div')
        el.style.cssText = card('margin-top:16px;')
        const row = (label, value) => `
          <div style="display:flex;gap:10px;font-size:14px;padding:5px 0;">
            <span style="color:${C.muted};font-weight:600;min-width:64px;">${label}</span>
            <span style="color:${C.navy};font-weight:700;">${escapeReportHtml(value)}</span>
          </div>`
        el.innerHTML = `
          <div style="font-size:15px;font-weight:800;color:${C.navy};margin-bottom:6px;">معلومات الحصة</div>
          ${session.group_name ? row('الحصة', session.group_name) : ''}
          ${session.lesson_topic ? row('الدرس', session.lesson_topic) : ''}
          ${session.homework_text ? row('الواجب', session.homework_text) : ''}
        `
        return el
      })
    }

    builders.push(() => {  // 6 — narrative section title
      const el = document.createElement('div')
      el.style.cssText = 'margin-top:22px;'
      el.innerHTML = `
        <div style="font-size:17px;font-weight:800;color:${C.navy};display:flex;align-items:center;gap:10px;">
          <span style="display:inline-block;width:10px;height:10px;background:${C.gold};border-radius:3px;"></span>
          ملخص المتابعة والتوصيات
        </div>
        <div style="width:100%;height:2px;background:${C.line};margin-top:10px;"></div>
      `
      return el
    })

    // Narrative LINES as individual blocks — a page break can only fall
    // between lines, never through one (the old slicing cut them in half).
    const narrative = buildTextReport(s, { ranks, allStudents, session, examScores, today: todayStr })
    for (const line of String(narrative).split('\n')) {
      if (!line.trim()) {
        builders.push(() => {
          const el = document.createElement('div')
          el.style.cssText = 'height:10px;'
          return el
        })
      } else {
        builders.push(() => {
          const el = document.createElement('div')
          const emphasized = line.includes('التوصية') || line.startsWith('توصية')
          el.style.cssText = `font-size:15px;line-height:1.85;color:${C.body};padding-bottom:9px;${emphasized ? 'font-weight:700;color:' + C.navy + ';' : ''}`
          el.textContent = line
          return el
        })
      }
    }

    builders.push(() => {  // footer
      const el = document.createElement('div')
      el.style.cssText = `margin-top:26px;padding-top:16px;border-top:1px solid ${C.line};text-align:center;`
      el.innerHTML = `
        <div style="width:64px;height:3px;background:${C.gold};border-radius:2px;margin:0 auto 10px;"></div>
        <div style="font-size:12px;font-weight:600;color:${C.muted};">تم الإنشاء من نظام النخبة — ${escapeReportHtml(todayStr)}</div>
      `
      return el
    })

    // ── Measure blocks (after fonts are ready so line wraps are exact)
    if (document.fonts?.ready) await document.fonts.ready.catch(() => undefined)
    const meas = document.createElement('div')
    meas.setAttribute('dir', 'rtl')
    meas.style.cssText = `position:fixed;top:-20000px;left:-20000px;width:${CONTENT_W}px;${FONT}`
    document.body.appendChild(meas)
    const heights = builders.map((build) => {
      const node = build()
      meas.appendChild(node)
      const h = node.offsetHeight
      meas.removeChild(node)
      return h
    })
    document.body.removeChild(meas)

    // ── Pack blocks into A4 pages — a block is never split across pages
    const pages = []
    let cur = []
    let curH = 0
    builders.forEach((_, i) => {
      const h = heights[i]
      if (curH > 0 && curH + h > CONTENT_H) { pages.push(cur); cur = []; curH = 0 }
      cur.push(i)
      curH += h
    })
    if (cur.length) pages.push(cur)

    // ── Render each page at scale 3 (≈288 dpi) into the PDF
    const jsPDF = await loadJsPDF()
    const pdf = new jsPDF({ orientation: 'portrait', unit: 'mm', format: 'a4' })
    const pdfW = pdf.internal.pageSize.getWidth()
    const pdfH = pdf.internal.pageSize.getHeight()

    for (let p = 0; p < pages.length; p += 1) {
      const page = document.createElement('div')
      page.setAttribute('dir', 'rtl')
      page.style.cssText = `position:fixed;top:-9999px;left:-9999px;width:${PAGE_W}px;height:${PAGE_H}px;overflow:hidden;background:${C.paper};padding:${PAD_Y}px ${PAD_X}px;${FONT}`
      for (const i of pages[p]) page.appendChild(builders[i]())
      document.body.appendChild(page)
      let canvas
      try {
        canvas = await html2canvas(page, {
          scale: 3,
          useCORS: true,
          logging: false,
          backgroundColor: C.paper,
          windowWidth: PAGE_W,
          windowHeight: PAGE_H,
        })
      } finally {
        if (page.parentNode) page.parentNode.removeChild(page)
      }
      if (p > 0) pdf.addPage()
      // JPEG (not PNG) into jsPDF: Chromium text anti-aliasing noise makes
      // PNG-embedded pages balloon to tens of MB after jsPDF re-encodes them,
      // while JPEG at this render scale (~320 dpi, q .95) keeps the text
      // crisp at a fraction of the size.
      pdf.addImage(canvas.toDataURL('image/jpeg', 0.95), 'JPEG', 0, 0, pdfW, pdfH)
    }

    const fileName = `تقرير_${s.name}.pdf`
    const pdfBlob = pdf.output('blob')
    const pdfUrl = URL.createObjectURL(pdfBlob)

    // Never download implicitly. Callers must explicitly pass download: true.
    if (download) {
      const link = document.createElement('a')
      link.href = pdfUrl
      link.download = fileName
      document.body.appendChild(link)
      link.click()
      document.body.removeChild(link)
    }

    return { success: true, pdfUrl, pdfBlob, pages: pages.length }
  } catch (err) {
    console.error('Failed to generate student report PDF:', err)
    return { success: false }
  }
}


window.generateStudentReportPDF = generateStudentReportPDF