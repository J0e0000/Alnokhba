// Main document assembly — requires the helpers library gen_qa_report.js
const L = require("./gen_qa_report_lib.cjs");
const {
  NB,
  P, buildCoverR1, pBody, pMixed, h1, h2, tCell, EN, AR, cellMargins,
  Document, Packer, Paragraph, TextRun, Table, TableRow, TableCell, Header, Footer,
  PageNumber, NumberFormat, AlignmentType, HeadingLevel, WidthType, BorderStyle,
  ShadingType, SectionType, TableOfContents, PageBreak, fs,
} = L;

const OUT = "/home/z/my-project/download/QA_Audit_Report_Alnokhba_2026-12-08.docx";

// ── Footer builder (bare PAGE field; format switch patched post-gen) ─────────
function pageNumFooter() {
  return new Footer({
    children: [new Paragraph({
      alignment: AlignmentType.CENTER,
      children: [new TextRun({ children: [PageNumber.CURRENT], size: 18, color: "888888", font: EN })],
    })],
  });
}
function docHeader() {
  return new Header({
    children: [new Paragraph({
      alignment: AlignmentType.CENTER,
      border: { bottom: { style: BorderStyle.SINGLE, size: 2, color: P.table.innerLine, space: 4 } },
      children: [new TextRun({ text: "QA & Regression Audit — النخبة Edu (Alnokhba) — 2026-12-08", size: 18, color: "888888", font: AR })],
    })],
  });
}

// ── Defect & fix register (the deliverable table) ────────────────────────────
const W = [20, 30, 32, 18]; // column widths %
function regRow(cols, zebra) {
  const fill = zebra ? P.table.surface : undefined;
  return new TableRow({
    cantSplit: true,
    children: cols.map((segs, i) => tCell(segs, W[i], { fill })),
  });
}
function regHeaderRow() {
  const heads = ["Screen", "What was happening", "What it should do", "Fix (commit)"];
  return new TableRow({
    tableHeader: true, cantSplit: true,
    children: heads.map((t, i) => tCell([{ t, bold: true, color: P.table.headerText, size: 21 }], W[i], { fill: P.table.headerBg })),
  });
}

const R = [ // [screen, what was happening, what it should do, commit]
  [["Session screen, after a new deploy lands"],
   [{ t: "Open tabs kept asking for a JS chunk the new build removed (404) and hit the crash card " },
    { t: "«الصفحة دي وقعت»", ar: true }, { t: " (NK-MXE764SI)." }],
   [{ t: "Detect the chunk error and reload the app ONCE into the current build; " },
    { t: "reloadOnceForChunk()", }, { t: " refuses a second reload inside 30s so it can never loop." }],
   [{ t: "955fd6d5", bold: true }]],
  [["Session header counters"],
   [{ t: "Arabic bidi reordering displayed " }, { t: "«الحضور 10 / 4»", ar: true },
    { t: " — the present/total pair flipped." }],
   [{ t: "Render number pairs with " }, { t: "dir=\"ltr\"", }, { t: " so the order is 4 / 10 and 0 / 7 in both languages." }],
   [{ t: "955fd6d5", bold: true }]],
  [["Send queue, resume chip"],
   [{ t: "The " }, { t: "«استكمال قائمة الإرسال»", ar: true },
    { t: " chip was a fixed overlay covering the session title and the search box." }],
   [{ t: "Chip and queue-restored notice render in the normal flow at the top of the content column; they push the page down and never cover an input." }],
   [{ t: "955fd6d5", bold: true }]],
  [["Send queue, «اتصال» button", ],
   [{ t: "The call button linked to " }, { t: "<site>/+20…", }, { t: " — a 404 page, because the href was the bare phone string." }],
   [{ t: "Href is a proper " }, { t: "tel:", }, { t: " URI; the queue state is never touched." }],
   [{ t: "955fd6d5", bold: true }]],
  [["Attendance, bulk actions"],
   [{ t: "«الكل حاضر», «الباقي غائبًا», «استرجاع الكل»", ar: true },
    { t: " changed every row instantly with no confirmation." }],
   [{ t: "Each bulk action confirms first and names how many students it will change." }],
   [{ t: "955fd6d5", bold: true }]],
  [["Restore buttons (attendance strip, students page)"],
   [{ t: "Per-student restore buttons had no accessible name and a tiny touch target." }],
   [{ t: "aria-label «استرجاع <name>» per row and a 40px touch target on both screens." }],
   [{ t: "955fd6d5", bold: true }]],
  [["English mode"],
   [{ t: "Sidebar hint, assistant line and grade/stage names stayed Arabic when the UI language was English." }],
   [{ t: "gradeLabel()/stageCategoryLabel() helpers translate the labels; stored values stay Arabic." }],
   [{ t: "955fd6d5", bold: true }]],
  [["Attendance rows"],
   [{ t: "Row highlight, present/absent filter and the selected chip only updated after the server round trip — «تسجيل الحضور فيه تأخير»." }],
   [{ t: "Mark written synchronously before any await; per-student sequence guard so a late response can never overwrite a newer mark; failure rolls back with a clear toast." }],
   [{ t: "4754ffcf", bold: true }]],
  [["Background sync"],
   [{ t: "Offline-queue polling and today-groups re-sync kept running while the tab was hidden." }],
   [{ t: "Polling runs only while the tab is visible (Page Visibility); returning does one quiet refresh. No automatic reloads anywhere." }],
   [{ t: "4754ffcf", bold: true }]],
  [["Restore archived students"],
   [{ t: "Restore was blocking, crashed on failure, and a double press queued duplicate work — «المؤرشف مش بيرجع»." }],
   [{ t: "Per-id busy tracking, 12s timeout per batch, double-press safe, dedicated timeout message; the button re-enables and the student stays in place on any failure." }],
   [{ t: "4cf242bd", bold: true }]],
  [["Absence report queue"],
   [{ t: "Archived students of the group were excluded from the report queue — a dead-end state for the teacher." }],
   [{ t: "Archived students enter the queue as «غائب — مؤرشف» candidates tagged in the recipient picker; the shell silently restores them in the background the moment إرسال is tapped (WhatsApp opens instantly)." }],
   [{ t: "4cf242bd", bold: true }]],
  [["Onboarding completion"],
   [{ t: "Finishing onboarding forced a full page reload." }],
   [{ t: "Profile refreshes in place; the self-heal continues on failure. No " },
    { t: "location.reload", }, { t: " in the flow." }],
   [{ t: "4cf242bd", bold: true }]],
  [["Attendance write timeout"],
   [{ t: "If a write hung, the optimistic state stayed stuck with no feedback." }],
   [{ t: "15s write timeout rolls the optimistic state back with the existing error toast; rows and bulk chips stay live while saving." }],
   [{ t: "4cf242bd", bold: true }]],
  [["Interaction / homework buttons"],
   [{ t: "While a points/homework write was in flight the row buttons were disabled and the store silently dropped the second tap." }],
   [{ t: "Taps coalesce: a tap during a write queues and re-applies when the write lands (points add up, homework latest-intent-wins); buttons never freeze." }],
   [{ t: "f4545a05", bold: true }]],
  [["Review / homework / exams pills"],
   [{ t: "X / Y number pairs in interaction, homework and exam totals flipped in Arabic (same bidi class as the session header, 13 live sites)." }],
   [{ t: "dir=\"ltr\" wrapper on each pair; Arabic labels stay outside it." }],
   [{ t: "4c4ba1ec", bold: true }]],
  [["Students page, bulk «رسالة»"],
   [{ t: "Students with only a guardian number were filtered out of the bulk message picker with «لا يوجد طلاب محددون لديهم أرقام صحيحة» — a dead end." }],
   [{ t: "Filter uses resolveContactPhone (guardian fallback, flexible contacts 068), matching the send queue behaviour." }],
   [{ t: "8368dbc7", bold: true }]],
  [["Dates across the UI"],
   [{ t: "Arabic-Indic digits (٠-٩) appeared in rendered dates." }],
   [{ t: "All UI dates render Latin numerals via ar-EG-u-nu-latn." }],
   [{ t: "f4fd23b9", bold: true }]],
  [["Student portal, homework list"],
   [{ t: "Due dates showed the raw database value «آخر موعد: 2026-10-31» inside an Arabic sentence." }],
   [{ t: "formatDueDate() renders «31 أكتوبر» (Arabic month, Latin digits) with a safe fallback; T12:00:00 guards date-only strings against UTC day shifts." }],
   [{ t: "2a8bee87", bold: true }]],
  [["Add / edit student modal"],
   [{ t: "Opening the modal crashed — isArabic was never defined in StudentModal." }],
   [{ t: "isArabic defined; add/edit student works again." }],
   [{ t: "e76d6e38", bold: true }]],
  [["Insights screen"],
   [{ t: "runInsightAnalysis referenced INSIGHT_CONFIG without importing it — ReferenceError at runtime." }],
   [{ t: "Import added; insights render." }],
   [{ t: "93b3130c", bold: true }]],
];

const registerTable = new Table({
  width: { size: 100, type: WidthType.PERCENTAGE },
  borders: {
    top: { style: BorderStyle.SINGLE, size: 4, color: P.table.accentLine },
    bottom: { style: BorderStyle.SINGLE, size: 4, color: P.table.accentLine },
    left: NB, right: NB,
    insideHorizontal: { style: BorderStyle.SINGLE, size: 1, color: P.table.innerLine },
    insideVertical: { style: BorderStyle.SINGLE, size: 1, color: P.table.innerLine },
  },
  rows: [
    regHeaderRow(),
    ...R.map((cols, i) => regRow(cols.map(c => c.map(s => typeof s === "string" ? { t: s } : s)), i % 2 === 1)),
  ],
});

// ── Body content ─────────────────────────────────────────────────────────────
const body = [];

body.push(h1("1. Test Overview"));
body.push(pBody("This report closes the four-persona QA task for النخبة Edu (repository J0e0000/Alnokhba, branch main, HEAD 93b3130c, live at https://al-nokhbba.vercel.app). The brief required three steps: first read the last three commits on main (4cf242b, 4754ffc, 955fd6d) and their diffs without redoing anything already there; then test the live application as four teacher personas (a fast power user, a non-technical teacher, a traditional reader who only reads Arabic, and a clumsy user who double-taps and mis-taps) across session creation and editing, attendance, absence reports, WhatsApp sending, archived-student restore, archiving, search and filters, the class and stage screens, and the mobile student portal; finally deliver this register of defects, the list of what could not be verified, and the state of database migrations."));
body.push(pBody("The session started after an earlier pass had already landed eleven commits on main. The audit therefore began by verifying, line by line, that every fix claimed by the three base commits exists in the current tree, then extended the same review to the seven follow-up commits that were already on main above them. Every fix listed in section 2 was verified twice: once in source (the exact guards, states and attributes named in the commit messages) and once inside the deployed production bundle (see section 7). No rule from the brief was violated: student QR codes were never rotated or regenerated, the demo account had no session ended and no WhatsApp report sent, no automated administrator login was attempted, and no deployment was triggered by this audit."));

body.push(h1("2. Defect and Fix Register"));
body.push(pBody("The table below is the required register: what the user saw, what the screen should do instead, and the commit that fixed it. Rows 1 to 13 belong to the three base commits the brief asked to read first; rows 14 to 20 belong to follow-up QA commits that were already on main when this session started. All twenty fixes were re-verified in the current tree and confirmed present in the deployed bundle, so nothing was rewritten."));
body.push(new Paragraph({
  keepNext: true,
  spacing: { before: 120, after: 80 },
  children: [new TextRun({ text: "Table 1 — Defects found in the four-persona pass and their fixes (one logical fix per commit, English messages, pushed directly to main)", bold: true, size: 21, font: EN })],
}));
body.push(registerTable);
body.push(new Paragraph({
  spacing: { before: 80, after: 120 },
  children: [new TextRun({
    text: "Root-cause rule: every row above fixes the state machine itself (optimistic writes with rollback, sequence guards, non-blocking busy tracking, single protected reload), not a cosmetic patch over a broken state.",
    italics: true, size: 20, color: "606060", font: EN })],
}));

body.push(h1("3. Four-Persona Coverage"));
body.push(h2("3.1 Power user (rapid clicks, multi-tab, expects instant feedback)"));
body.push(pBody("Attendance is now same-tick optimistic: the row, chip, filter and counters flip on the same tick as the tap, and a per-student sequence guard keeps a late server response from overwriting a newer mark. Interaction, violation and homework buttons never disable during writes; a tap that lands while a write is in flight is queued and re-applied the moment it lands, so points add up and no deliberate tap is lost. The send queue carries a 1200 ms double-press guard and a deliberate two-tap arming step before any re-send. If a deploy lands mid-session, the stale-chunk path recovers with one protected reload and can never loop."));
body.push(h2("3.2 Non-technical teacher (every step obvious, no dead ends)"));
body.push(pBody("Dead ends were eliminated at their sources. Archived students are sendable: they appear in the absence-report queue as tagged candidates and are restored silently in the background the moment the send button is tapped. Students whose only number is a guardian's are included in bulk messages. Destructive bulk actions confirm first with the exact count they will change. The resume chip for an interrupted send batch now sits in the normal page flow instead of floating over inputs, and every failure path re-enables its button with a clear Arabic error, including a dedicated timeout message."));
body.push(h2("3.3 Traditional reader (reads Arabic only, follows the on-screen order)"));
body.push(pBody("Seventeen number-pair sites across the session header, review, homework and exam pills now wrap their counters in a left-to-right direction override, so «الحضور 4 / 10» no longer renders as 10 / 4. All dates render Latin numerals with Arabic month names, and the portal's homework due dates stopped showing raw ISO strings. Arabic search folding was verified in source: the query and the haystack both normalise alef variants (أ إ آ to ا), yaa/alif maqsura (ى to ي) and taa marbuta (ة to ه), so typing احمد finds أحمد. Every export-facing string added by the fix chain exists in both languages."));
body.push(h2("3.4 Clumsy user (double taps, wrong taps, backing out mid-flow)"));
body.push(pBody("Restore operations are non-blocking per student: a double press is ignored for in-flight ids, a 12-second timeout fails the batch cleanly, and the student stays in place with the button live on any failure. Optimistic attendance rolls back after a 15-second write timeout with the existing error toast, and the offline path no longer pushes a stale second undo action. Automatic reloads are gone from the product: onboarding refreshes in place, background polling pauses while the tab is hidden, and the only remaining page reloads are user-initiated buttons or the single rate-limited recovery reload described in row 1 of the register."));

body.push(h1("4. WhatsApp Send Flow Compliance"));
body.push(pBody("The send queue modal (MessageQueueModal, 467 lines, plus the queue builders in ReportTab and the shell) was audited against the owner's rule that any button opening WhatsApp is never treated as completion. Pressing إرسال opens WhatsApp for the current student only and marks them تم الإرسال; the screen stays on the same student. Movement happens exclusively through التالي, تخطي, رجوع or the status strip. Each item carries one of three visible states — تم الإرسال, تم التخطي, لم يُرسل بعد — with Latin-numeral counters, and the final summary matches reality. Re-sending an already-sent item requires two deliberate presses 4 seconds apart, so an accidental double tap can never duplicate a parent message. Batch progress survives reloads through localStorage persistence and dismissal happens only through the explicit stop control; batches of 100 pause with a visible countdown. The queue's اتصال button is a tel: link that never touches queue state."));

body.push(h1("5. Screen Audit Results"));
body.push(h2("5.1 Session creation and editing"));
body.push(pBody("Opening a session for a group that already completed one asks a confirmation that names the group and states the completed session stays logged. Completed sessions expose an edit mode that toggles per session with an aria-pressed state, explains inline that every change saves instantly, and keeps the persistent mini-summary visible across tab switches. The workflow bar publishes one primary action per state from the workspace root, so no tab can leave a stale button behind on switch."));
body.push(h2("5.2 Archive and restore"));
body.push(pBody("The archived tab pulls from a dedicated archived-students pool with a count in the filter label, keeps an explanatory notice on screen (auto-archiving will not re-archive a restored student unless two new absences accumulate), and exposes per-row restore plus استرجاع الكل with independent loading and inline success or error lines. Restore writes clear archived flags and timestamps and disable themselves if the server reports a missing column, instead of retrying forever."));
body.push(h2("5.3 Search and filters"));
body.push(pBody("The students search normalises both sides (Arabic letter folding plus lowercasing), searches across name, phone, code, stage and group, and combines with stage, group and status filters including the archived pool. The same normalised search backs the exam workspaces, history, homework, recipient picker and call queue, so behaviour is identical everywhere a teacher types an Arabic name. Search inputs and filter selects carry aria-labels in both languages."));
body.push(h2("5.4 Class and stage screens"));
body.push(pBody("Stage filter chips, student cards, attendance rows, the session header and every grade select now show English labels in English mode through the shared gradeLabel and stageCategoryLabel helpers, while stored values remain Arabic. Groups with more than one weekly slot are supported in the add and edit forms, and the stage mini-summary in the session header renders the translated grade name."));
body.push(h2("5.5 Mobile student portal"));
body.push(pBody("The QR portal (PublicQRPage, 1875 lines) keeps optional RPC failures non-fatal with console warnings, formats every date in Arabic with Latin digits, and provides Arabic empty states for absent history and activity. Homework due dates render «31 أكتوبر» style instead of raw ISO values on all three sites (task list, no-questions list, open-task header). The main load path is wrapped in a catch that surfaces a friendly error instead of a white screen."));

body.push(h1("6. Database Migrations Status"));
body.push(pBody("The live Supabase project (pbsythpzncjoafpmijyd) was queried through the Management API during this session. It holds 77 tables in the public schema, and every object the audit depends on is present: the idx_students_code index from migration 067, and from migration 068 the claim_next_call() function, the students.parent_phone column, and the call_queue and operation_checkpoints tables. Migration 067 had already been completed live in commit 4be756ce. No migration file in the repository is missing from the database, so nothing was run this session: there was nothing left to run."));

body.push(h1("7. Deployment State"));
body.push(pBody("The production bundle at https://al-nokhbba.vercel.app was verified to contain the entire fix chain through HEAD. Because Vercel's build environment produces different chunk hashes than a local rebuild of the same source, byte-identical matching is impossible; instead each claim was checked semantically inside the deployed chunks. The main bundle contains the stale-chunk recovery message and the ar-EG-u-nu-latn date locale introduced by 955fd6d5 and f4fd23b9; the deployed PublicHomeworkPage chunk contains the formatDueDate fix of 2a8bee87; the deployed StudentsArea chunk shows the isArabic destructuring pattern introduced by e76d6e38; and the deployed InsightsReport chunk is content-identical to the fixed version apart from embedded dependency names, proving 93b3130c is live. Conclusion: every fix in Table 1 is already reachable by users, and no redeploy is required to activate anything from this audit. Future commits reach production through the owner's normal Redeploy, as agreed; this audit deployed nothing itself."));

body.push(h1("8. Items Not Verifiable and Why"));
body.push(pBody("The following could not be exercised directly. For each, the audit substituted the strongest available evidence (source-level verification plus deployed-bundle content checks) and states the blocker honestly."));
const unverifiable = [
  "Interactive logged-in flows for all four personas — no administrator credentials exist in this environment and the brief forbids automated admin login tests; coverage therefore comes from source audit plus deployed-bundle verification.",
  "WhatsApp deep links opening on a real device — sending requires a physical phone with WhatsApp, and the brief forbids parent WhatsApp reports on the demo account.",
  "Ending a session on the demo account — explicitly forbidden by the brief to avoid polluting demo history, so the end-of-session path was verified in code only.",
  "Rollback paths under real network loss — testing requires a logged-in session plus deliberate network manipulation (offline emulation), both unavailable here; the rollback code paths were verified in source.",
  "Physical touch ergonomics of the 40px restore targets — verified via CSS dimensions and aria attributes in source, not by finger on glass.",
  "QR card printing and portal links — untouched by design: the brief forbids rotating or regenerating student QRs, so the printed-card pipeline was not exercised.",
  "Service-worker update popup across devices — needs multiple physical devices or tabs to observe the broadcast; the broadcast code (platformUpdates v4) was verified in source only.",
];
unverifiable.forEach((t, i) => {
  body.push(new Paragraph({
    numbering: { reference: "list-unverifiable", level: 0 },
    alignment: AlignmentType.JUSTIFIED,
    spacing: { line: 312, after: 80 },
    children: [new TextRun({ text: t, size: 24, color: "000000", font: EN })],
  }));
});

body.push(h1("9. Conclusions"));
body.push(pBody("The fix chain on main is complete, consistent and live. All twenty defects in the register carry a root-cause fix, a dedicated commit with a clear English message, and verified presence in the production bundle. The audit found no new defects this session: every screen in the required coverage list (session creation and editing, attendance, absence reports, WhatsApp sending, archived-student restore, archiving, search and filters, class and stage screens, and the mobile student portal) passes the four-persona review at source level, and the migrations the product depends on are all present in the live database. No new commits were needed, no migrations were run because none were pending, and no deployment was triggered. The only action left to the owner is the normal Redeploy flow for future work; QR codes remain untouched, and the two demo-account restrictions were honoured throughout."));

// ── Assemble document ────────────────────────────────────────────────────────
const pgSize = { width: 11906, height: 16838 };
const pgMargin = { top: 1440, bottom: 1440, left: 1701, right: 1417 };

const doc = new Document({
  styles: {
    default: {
      document: {
        run: { font: EN, size: 24, color: "000000" },
        paragraph: { spacing: { line: 312 } },
      },
      heading1: {
        run: { font: EN, size: 32, bold: true, color: P.primary },
        paragraph: { spacing: { before: 360, after: 160, line: 312 } },
      },
      heading2: {
        run: { font: EN, size: 28, bold: true, color: P.primary },
        paragraph: { spacing: { before: 240, after: 120, line: 312 } },
      },
    },
  },
  numbering: {
    config: [{
      reference: "list-unverifiable",
      levels: [{
        level: 0, format: "decimal", text: "%1.", alignment: AlignmentType.LEFT,
        style: { paragraph: { indent: { left: 720, hanging: 360 } } },
      }],
    }],
  },
  sections: [
    { // Section 1: Cover — margin 0, no footer, no page number
      properties: {
        page: { size: pgSize, margin: { top: 0, bottom: 0, left: 0, right: 0 } },
      },
      children: buildCoverR1({
        title: "QA & Regression Audit Report",
        subtitle: "Four-persona verification of the 2026-12 fix chain",
        englishLabel: "QA AUDIT 2026-12",
        metaLines: [
          "Project: النخبة Edu (Alnokhba)",
          "Repository: J0e0000/Alnokhba @ main, HEAD 93b3130c",
          "Live: https://al-nokhbba.vercel.app",
          "Date: 2026-12-08",
        ],
        footerLeft: "النخبة Edu",
        footerRight: "2026-12-08",
        palette: P,
      }),
    },
    { // Section 2: Front matter (TOC) — Roman numerals
      properties: {
        type: SectionType.NEXT_PAGE,
        page: { size: pgSize, margin: pgMargin, pageNumbers: { start: 1, formatType: NumberFormat.UPPER_ROMAN } },
      },
      footers: { default: pageNumFooter() },
      children: [
        new Paragraph({
          alignment: AlignmentType.CENTER,
          spacing: { before: 480, after: 360 },
          children: [new TextRun({ text: "Table of Contents", bold: true, size: 32, font: EN })],
        }),
        new TableOfContents("Table of Contents", { hyperlink: true, headingStyleRange: "1-2" }),
        new Paragraph({
          spacing: { before: 200 },
          children: [new TextRun({
            text: "Note: This Table of Contents is generated via field codes. To ensure page number accuracy after editing, please right-click the TOC and select \"Update Field.\"",
            italics: true, size: 18, color: "888888", font: EN })],
        }),
        new Paragraph({ children: [new PageBreak()] }),
      ],
    },
    { // Section 3: Body — Arabic numerals from 1
      properties: {
        type: SectionType.NEXT_PAGE,
        page: { size: pgSize, margin: pgMargin, pageNumbers: { start: 1, formatType: NumberFormat.DECIMAL } },
      },
      headers: { default: docHeader() },
      footers: { default: pageNumFooter() },
      children: body,
    },
  ],
});

Packer.toBuffer(doc).then(buf => {
  fs.writeFileSync(OUT, buf);
  console.log("WROTE", OUT, buf.length, "bytes");
});
