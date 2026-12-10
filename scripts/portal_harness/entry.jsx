import { createRoot } from 'react-dom/client'
import PortalApp from '../../frontend/src/portal/PortalApp.jsx'

const now = new Date()
const d = (offsetDays, hh = 12, mm = 0) => {
  const x = new Date(now)
  x.setDate(x.getDate() + offsetDays)
  x.setHours(hh, mm, 0, 0)
  return x.toISOString()
}

const portal = {
  student: { name: 'أحمد محمود عبد الله', group_name: 'مجموعة بمعادين', stage: 'الصف الثالث الثانوي', points: 142 },
  teacherName: 'م. محمود الشريف',
  announcements: [{ id: 'a1', title: 'إعلان مهم', message: 'امتحان الشهر الأسبوع الجاي إن شاء الله — راجع التكامل كويس' }],
  homework: [
    { id: 'h1', title: 'حل تمارين الكتاب صفحة 84 و 85', due_date: d(0, 23, 59), done: false },
    { id: 'h2', title: 'مراجعة درس التكامل بالتعويض', due_date: d(-2, 23, 59), done: false },
    { id: 'h3', title: 'ملزمة أسئلة الاشتقاق', due_date: d(3, 23, 59), done: false },
    { id: 'h4', title: 'واجب الأسبوع الماضي', done: true, submission: { submitted_at: d(-6), score: 9, max_score: 10 } },
  ],
  examResults: [
    { id: 'e1', title: 'امتحان الفصل الدراسي الأول', total: 27, max: 30, date: d(-4) },
    { id: 'e2', title: 'امتحان القصة والقطعة', total: 14, max: 20, date: d(-12) },
  ],
  standaloneExams: [],
  onlineExams: { exams: [] },
  lessonSessions: Array.from({ length: 13 }).map((_, i) => ({
    id: `ls${i}`,
    session_date: d(-(i * 7 + 3), 16, 0),
    lesson_topic: i % 2 ? 'التكامل بالتعويض — تطبيقات شاملة' : 'التفاضل وتطبيقاته — النهايات',
    group_name: 'مجموعة بمعادين',
    attendance_status: i === 4 ? 'غائب' : 'حاضر',
  })),
  lessonAttendance: [],
  attendance: [],
  upcomingSessions: [d(2, 16, 0), d(4, 16, 0)],
  sessionToday: { id: 'ls-t', session_date: d(0, 16, 0), lesson_topic: 'المشتقة العكسية — تطبيقات شاملة', group_name: 'مجموعة بمعادين', status: 'open', started_at: d(0, 15, 30) },
  stageSchedule: [
    { weekday: 0, group_name: 'مجموعة بمعادين — أعدادي' },
    { weekday: 2, group_name: 'مجموعة بمعادين — ثانوي' },
    { weekday: 4, group_name: 'مجموعة بمعادين — أعدادي' },
  ],
  stageName: 'الصف الثاني الإعدادي',
  lessonPrice: 300,
  paymentSummary: { totalPaid: 300 },
  notifications: [
    { id: 'n1', title: 'نتيجة امتحان', message: 'نزلت نتيجة امتحان الفصل الدراسي الأول', is_read: false, created_at: d(-1) },
    { id: 'n2', title: 'واجب جديد', message: 'حل تمارين الكتاب صفحة 84 و 85', is_read: true, created_at: d(-3) },
  ],
  activity: [],
  unreadNotificationCount: 1,
  refreshedAt: now.toISOString(),
  accessStatus: null,
  ranks: [{ min: 0, title: 'متعاون' }, { min: 50, title: 'مجتهد' }, { min: 120, title: 'نجم النخبة' }],
}

const noop = () => {}
createRoot(document.getElementById('root')).render(
  <PortalApp
    state="ready"
    portal={portal}
    onEnablePush={noop} pushEnabled pushMessage={null} pushDismissed onDismissQuiet={noop}
    onMarkNotificationRead={noop} onMarkAllNotificationsRead={noop}
    onMarkHomeworkDone={async () => {}} onSubmitQuiz={async () => {}}
    onStartOnlineExam={noop} onDownloadReport={noop} downloadingReport={false}
    onOpenQR={noop} qrDataUrl={null} linkCopied={false}
    onCopyLink={noop} onShareLink={noop} onDownloadQR={noop}
    brandingLogoUrl="/nokhba-mark.svg"
  />,
)
