/**
 * §7.2–7.4 — the three sheets: QR card, session details, payments.
 * Bottom sheets on mobile, centred dialogs ≥1024 (CSS handles the switch).
 */
import { Sheet, Btn, Tag, Ltr } from './ui'

/** §7.2 — QR card: 220×220 in a gold frame, copy/share/download. */
export function QRSheet({ portal, qrDataUrl, linkCopied, onCopy, onShare, onDownload, onClose }) {
  return (
    <Sheet title="بطاقة الحضور" onClose={onClose}>
      <p className="nk-row-meta" style={{ margin: 0 }}>{portal.student?.name}</p>
      <div className="nk-qr-frame">
        {qrDataUrl ? <img src={qrDataUrl} alt="QR" /> : <div style={{ width: '100%', height: '100%' }} />}
      </div>
      <p className="nk-row-meta" style={{ textAlign: 'center' }}>
        الطالب يفتح الرابط ده من غير تسجيل دخول — ويقدر ينسخه أو يشاركه من صفحته.
      </p>
      <div className="nk-sheet-actions">
        <Btn primary block onClick={onCopy}>{linkCopied ? 'تم نسخ الرابط' : 'نسخ الرابط'}</Btn>
        <Btn ghost block onClick={onShare}>مشاركة الرابط</Btn>
        <Btn ghost block onClick={onDownload} disabled={!qrDataUrl}>تحميل QR</Btn>
      </div>
    </Sheet>
  )
}

/** §7.3 — session details: topic, meta, attendance tag, homework, video. */
export function SessionSheet({ session, onClose }) {
  const status = String(session?.attendance_status || '')
  const known = status && status !== 'لم يرصد'
  return (
    <Sheet title={session?.lesson_topic || 'تفاصيل الحصة'} onClose={onClose}>
      <div className="nk-info-row">
        <span className="nk-k">حالة الحضور</span>
        {known ? (
          <Tag kind={status === 'حاضر' || status === 'متأخر' ? 'done' : 'late'}>{status}</Tag>
        ) : (
          <span className="nk-v" style={{ fontWeight: 400, color: 'var(--nk-muted)' }}>لم يُسجَّل بعد</span>
        )}
      </div>
      {session?.homework_text && (
        <div className="nk-info-row">
          <span className="nk-k">الواجب</span>
          <span className="nk-v" style={{ fontWeight: 600, maxWidth: '60%' }}>{session.homework_text}</span>
        </div>
      )}
      {session?.session_date && (
        <div className="nk-info-row">
          <span className="nk-k">التاريخ</span>
          <span className="nk-v">{String(session.session_date).slice(0, 10)}</span>
        </div>
      )}
      {session?.video_link && (
        <div className="nk-sheet-actions">
          <a href={session.video_link} target="_blank" rel="noreferrer" style={{ textDecoration: 'none' }}>
            <Btn primary block>مشاهدة فيديو الحصة</Btn>
          </a>
        </div>
      )}
    </Sheet>
  )
}

/** §7.4 — payments: price/paid/remaining + «التفاصيل من المدرس.» */
export function PaymentsSheet({ portal, onClose }) {
  const price = Number(portal?.lessonPrice || 0)
  const paid = Number(portal?.paymentSummary?.totalPaid || 0)
  const remaining = Math.max(0, price - paid)
  return (
    <Sheet title="حساب الحصص" onClose={onClose}>
      <div className="nk-info-row">
        <span className="nk-k">سعر الحصة</span>
        <span className="nk-v"><Ltr>{price}</Ltr> جنيه</span>
      </div>
      <div className="nk-info-row">
        <span className="nk-k">المدفوع</span>
        <span className="nk-v"><Ltr>{paid}</Ltr> جنيه</span>
      </div>
      <div className="nk-info-row">
        <span className="nk-k">المتبقي</span>
        <span className="nk-v" style={remaining > 0 ? { color: 'var(--nk-danger)' } : undefined}>
          <Ltr>{remaining}</Ltr> جنيه
        </span>
      </div>
      <p className="nk-footnote" style={{ marginTop: 10 }}>التفاصيل من المدرس.</p>
    </Sheet>
  )
}
