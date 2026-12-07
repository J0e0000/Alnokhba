import Icon from '../components/icons'
import { useEffect } from 'react'
import { setSeo } from '../marketing/seo.js'

export const SEO = {
  title: 'سياسة الاسترجاع | النخبة',
  description: 'سياسة استرجاع أموال منصة النخبة: التجربة المجانية، الاسترداد خلال أول أيام بعد الدفع، تحويل المتبقي رصيدًا للشهر التالي، وحد الاسترداد بعد الشهر الثاني.',
  path: '/refund',
}

// ═══════════════════════════════════════════════════════════════════════════
// REFUND PAGE — the four owner-approved terms (relay #34, 2026-12-05), worded
// exactly as approved, with NO additions and no promises beyond them.
// ═══════════════════════════════════════════════════════════════════════════
export default function RefundPage() {
  useEffect(() => setSeo(SEO), [])
  return (
    <div dir="rtl" className="min-h-screen" style={{ background: 'var(--brand-bg, #F6F7FB)', color: 'var(--fg, #0F172A)' }}>
      <header className="px-5 py-5 sm:px-8">
        <div className="mx-auto flex max-w-3xl items-center justify-between">
          <div className="flex items-center gap-2">
            <img src="/nokhba-mark.svg" alt="شعار النخبة" className="h-8 w-8 rounded-lg" />
            <b className="text-base">النخبة</b>
          </div>
          <a href="/" className="text-[.78rem] font-extrabold rounded-xl px-4 py-2" style={{ background: 'var(--brand-navy, #0B1F3A)', color: '#fff' }}>
            الرئيسية
          </a>
        </div>
      </header>

      <main className="mx-auto max-w-3xl px-5 pb-16 sm:px-8">
        <h1 className="text-2xl font-black mt-2 mb-2">سياسة الاسترجاع</h1>
        <p className="text-[.8rem] text-fg-muted mb-8">آخر تحديث: ديسمبر 2026 — بنكتبها بالعربي البسيط عشان تكون واضحة للكل.</p>

        <section className="glass-card p-5 mb-4">
          <h2 className="text-[1rem] font-black mb-2">1. التجربة المجانية قبل أي دفع</h2>
          <p className="text-[.85rem] leading-8 mb-0">
            فيه تجربة مجانية مدتها سبعة أيام قبل أي دفع.
          </p>
        </section>

        <section className="glass-card p-5 mb-4">
          <h2 className="text-[1rem] font-black mb-2">2. الاسترداد الكامل في أول سبعة أيام بعد الدفع</h2>
          <p className="text-[.85rem] leading-8 mb-0">
            لو طلب الاسترداد جاء خلال أول سبعة أيام بعد الدفع، يتم استرداد كامل المبلغ نقديًا.
          </p>
        </section>

        <section className="glass-card p-5 mb-4">
          <h2 className="text-[1rem] font-black mb-2">3. بعد السبعة أيام: رصيد للشهر التالي</h2>
          <p className="text-[.85rem] leading-8 mb-0">
            بعد انقضاء أول سبعة أيام من الدفع، لا يوجد استرداد نقدي — المبلغ المتبقي يتحول رصيدًا للشهر التالي. الإلغاء مسموح في أي وقت، وينتهي بنهاية الشهر المدفوع.
          </p>
        </section>

        <section className="glass-card p-5">
          <h2 className="text-[1rem] font-black mb-2">4. بعد بدء الشهر المدفوع الثاني</h2>
          <p className="text-[.85rem] leading-8 mb-0">
            بعد بدء الشهر المدفوع الثاني لا يوجد أي استرداد.
          </p>
        </section>
      </main>

      <footer className="border-t px-5 py-6 text-center text-[.72rem] text-fg-muted">
        النخبة — كل شغل المدرس في مكان واحد
      </footer>
    </div>
  )
}
