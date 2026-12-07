import Icon from '../components/icons'
import { useEffect } from 'react'
import { setSeo } from '../marketing/seo.js'

const WHATSAPP_SUPPORT = 'https://wa.me/201288311778'

export const SEO = {
  title: 'شروط الاستخدام | النخبة',
  description: 'شروط استخدام منصة النخبة Edu للمدرّس: الحساب والتجربة، الاشتراك والتفعيل عبر واتساب، مسؤوليات المدرس، وحقوق البيانات — بوضوح وببساطة.',
  path: '/terms',
}

// ═══════════════════════════════════════════════════════════════════════════
// TERMS PAGE — real destination for the signup consent line («بإنشاء الحساب
// أنت توافق على شروط الاستخدام وسياسة الخصوصية») and future footer links.
// Plain honest Arabic, same shell as the privacy page. Service-level terms
// only — no legal-entity details (those come from the owner, not invented).
// ═══════════════════════════════════════════════════════════════════════════
export default function TermsPage() {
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
        <h1 className="text-2xl font-black mt-2 mb-2">شروط الاستخدام</h1>
        <p className="text-[.8rem] text-fg-muted mb-8">آخر تحديث: ديسمبر 2026 — بنكتبها بالعربي البسيط عشان تكون واضحة للكل.</p>

        <section className="glass-card p-5 mb-4">
          <h2 className="text-[1rem] font-black mb-2">1. الخدمة</h2>
          <p className="text-[.85rem] leading-8 mb-0">
            النخبة Edu منصة لإدارة الشغل اليومي للمدرّس مع طلابه: الطلاب والمجموعات، الحصص والحضور، الواجبات والامتحانات، النقاط والرتب، وتقارير أولياء الأمور على واتساب. الحساب بيفتح للمدرّس أو فريقه المعتمد، وبوابة الطالب وولي الأمر بتشتغل برابط خاص من غير كلمة سر.
          </p>
        </section>

        <section className="glass-card p-5 mb-4">
          <h2 className="text-[1rem] font-black mb-2">2. الحساب والتجربة</h2>
          <p className="text-[.85rem] leading-8 mb-0">
            إنشاء الحساب مجاني ويحتاج الاسم ورقم واتساب وإيميل وكلمة مرور — من غير بطاقة دفع. التجربة المجانية بتفتح كل المميزات، وبعد انتهائها الحساب بيتوقف مؤقتًا (مش بيتشال) وبياناتك تفضل محفوظة. انت مسؤول عن الحفاظ على كلمة مرورك وعن دقة البيانات اللي بتدخلها، وعن إدارة حسابات المساعدين اللي بتفتحها.
          </p>
        </section>

        <section className="glass-card p-5 mb-4">
          <h2 className="text-[1rem] font-black mb-2">3. الاشتراك والدفع</h2>
          <p className="text-[.85rem] leading-8 mb-0">
            مفيش دفع أونلاين ولا تجديد تلقائي: السعر بيتأكد معك شخصيًا على واتساب قبل أي دفع، والتفعيل والتجديد بيتم بعد تأكيدك الصريح. الأسعار تبدأ من حد أدنى معلن، والتفاصيل النهائية حسب حجم شغلك وبتتفق عليها قبل الدفع.
          </p>
        </section>

        <section className="glass-card p-5 mb-4">
          <h2 className="text-[1rem] font-black mb-2">4. الاستخدام المقبول</h2>
          <p className="text-[.85rem] leading-8 mb-0">
            المنصة لتشغيل الأنشطة التعليمية بس. ممنوع إدخال بيانات مش حقيقية، أو استخدام الخدمة لأي غرض مخالف للقانون، أو محاولة الوصول لبيانات حسابات تانية أو اختبار أمن المنصة من غير إذن مكتوب. لو الحساب استُخدم بشكل يضر بالخدمة أو بالمستخدمين التانيين، يحق لنا إيقافه مؤقتًا وبتبلاغك الأول.
          </p>
        </section>

        <section className="glass-card p-5 mb-4">
          <h2 className="text-[1rem] font-black mb-2">5. بياناتك وبيانات طلابك</h2>
          <p className="text-[.85rem] leading-8 mb-0">
            بياناتك وبيانات طلابك ملكك: بيانات كل حساب معزولة عن غيره على مستوى قاعدة البيانات، وتقدر في أي وقت تحذف بيانات أي طالب بسجلاته من داخل المنصة، أو تحذف كل بيانات حسابك من صفحة الإعدادات، أو تطلب سيّر الحساب نهائيًا على واتساب الدعم. التفاصيل كاملة في <a href="/privacy" className="font-bold underline decoration-[var(--brand-gold)] underline-offset-4">سياسة الخصوصية</a>.
          </p>
        </section>

        <section className="glass-card p-5 mb-4">
          <h2 className="text-[1rem] font-black mb-2">6. توفر الخدمة والتعديلات</h2>
          <p className="text-[.85rem] leading-8 mb-0">
            بنسعى إن المنصة تفضل شغالة ومستقرة، بس زي أي خدمة سحابية ممكن تحصل انقطاعات صيانة أو أعطال — ولو حصل، الإبلاغ بيجي من داخل المنصة أو على واتساب الدعم. بنقدر نحدّث الشروط أو المميزات؛ أي تغيير جوهري في الشروط بينزل على الصفحة دي بتحديث التاريخ، والتغييرات اللي بتأثر على بياناتك بتنبلّغ بيها قبل ما تتفعل.
          </p>
        </section>

        <section className="glass-card p-5">
          <h2 className="text-[1rem] font-black mb-2">7. التواصل</h2>
          <p className="text-[.85rem] leading-8 mb-3">
            أي سؤال عن الشروط أو الحساب — كلمنا على واتساب وهنرد بسرعة.
          </p>
          <a href={WHATSAPP_SUPPORT} target="_blank" rel="noreferrer" className="inline-flex items-center gap-2 rounded-2xl px-5 py-3 text-[.85rem] font-black text-white" style={{ background: '#25D366' }}>
            <Icon name="phone" size={15} style={{ marginInlineEnd: 6, verticalAlign: '-0.2em' }} />تواصل على واتساب
          </a>
        </section>
      </main>

      <footer className="border-t px-5 py-6 text-center text-[.72rem] text-fg-muted">
        النخبة — كل شغل المدرس في مكان واحد
      </footer>
    </div>
  )
}
