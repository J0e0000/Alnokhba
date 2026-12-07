import Icon, { hasIcon } from '../components/icons'
import { useEffect } from 'react'
import { setSeo } from '../marketing/seo.js'

const WHATSAPP_SUPPORT = 'https://wa.me/201288311778'

// Exported for the build-time prerender (scripts/prerender.mjs). Until now
// this page never set its own head — it inherited the homepage title and a
// canonical pointing at "/" (wrong). Fixed here + in the static HTML.
export const SEO = {
  title: 'سياسة الخصوصية | النخبة',
  description: 'خصوصية بياناتك وبيانات طلابك في منصة النخبة: إيه اللي بنخزنه، إزاي بنحميه، ومين يشوفه — بوضوح وببساطة.',
  path: '/privacy',
}

// ═══════════════════════════════════════════════════════════════════════════
// PRIVACY PAGE — plain, honest Arabic. Updated 2026-12-05 (compliance pass):
// + minors section, WhatsApp-as-report-channel disclosure, hosting +
//   analytics disclosure, cookies/local-storage section, account-deletion
//   wording that matches the real in-app deletion flow. Claims about
//   database-level isolation match the verified migration history.
// ═══════════════════════════════════════════════════════════════════════════
export default function PrivacyPage() {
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
        <h1 className="text-2xl font-black mt-2 mb-2">سياسة الخصوصية</h1>
        <p className="text-[.8rem] text-fg-muted mb-8">آخر تحديث: ديسمبر 2026 — بنكتبها بالعربي البسيط عشان تكون واضحة للكل.</p>

        <section className="glass-card p-5 mb-4">
          <h2 className="text-[1rem] font-black mb-2">1. البيانات اللي بنجمعها</h2>
          <p className="text-[.85rem] leading-8 mb-0">
            المنصة بتجمع الحد الأدنى اللازم لتشغيل شغل المدرّس: اسم الطالب ومرحلته ومجموعته، رقم هاتف ولي الأمر (للتواصل وتقارير واتساب)، بيانات الحضور والواجبات والامتحانات والنقاط، وشعار الأكاديمية واسمها لو المدرس اختار يضيفهم. مش بنجمع أي بيانات دفع بنكية، ومفيش تسجيل دخول للطالب — البوابة بتاعته بتفتح برابط خاص بيه فقط.
          </p>
        </section>

        <section className="glass-card p-5 mb-4">
          <h2 className="text-[1rem] font-black mb-2">2. بيانات القاصرين</h2>
          <p className="text-[.85rem] leading-8 mb-0">
            أغلب الطلاب على المنصة قاصرون، وبياناتهم بتدخلها وتديرها جهة التعليم نفسها (المدرّس أو إدارة الأكاديمية) بصفتها المسؤولة عنها — المنصة مش بتجمع بيانات من القاصرين مباشرةً ومفيش حسابات للطلاب ولا تسجيل دخول ليهم. بيانات الطالب بتظهر بس في بوابته الخاصة برابط QR ولمدرّسه وولي أمره. ولي الأمر يقدر في أي وقت يطلب تصحيح أو حذف بيانات ابنه من المدرّس المسؤول أو مننا مباشرةً على واتساب الدعم، والطلب بيتنفذ بسرعة.
          </p>
        </section>

        <section className="glass-card p-5 mb-4">
          <h2 className="text-[1rem] font-black mb-2">3. إزاي بنستخدم البيانات</h2>
          <p className="text-[.85rem] leading-8 mb-0">
            البيانات بتُستخدم في الغرض الواحد اللي اتعملت من أجله: إدارة الحصص والحضور، حساب النقاط والترتيب، تجهيز تقارير أولياء الأمور، عرض حالة الطالب في بوابته الشخصية، وإشعارات الحصص والنتائج. مش بنبيع البيانات ولا بنشاركها مع أطراف ثالثة لأغراض تسويقية.
          </p>
        </section>

        <section className="glass-card p-5 mb-4">
          <h2 className="text-[1rem] font-black mb-2">4. واتساب كقناة للتقارير والتواصل</h2>
          <p className="text-[.85rem] leading-8 mb-0">
            تقارير أولياء الأمور بتتولد جوه المنصة، والمدرّس بيراجعها وبيبعتها بنفسه من واتسابه الشخصي لرقم ولي الأمر — المنصة نفسها مش بتبعت أي رسالة أوتوماتيك لأي رقم، ومفيش اتصال بأي مزود واتساب أو خدمة رسائل مدفوعة. نفس الكلام للدعم: أي تواصل معنا بيكون مباشر على واتساب الدعم اللي معلن في الصفحات.
          </p>
        </section>

        <section className="glass-card p-5 mb-4">
          <h2 className="text-[1rem] font-black mb-2">5. مين شايف البيانات</h2>
          <p className="text-[.85rem] leading-8 mb-0">
            كل حساب (مدرس + مساعديه المعتمدين) شايف بيانات طلابه هو فقط — بيانات كل حساب معزولة عن غيره على مستوى قاعدة البيانات. الطالب/ولي الأمر بيفتح بوابة الطالب برابطه الخاص وبيشوف بياناته هو فقط. فريق التشغيل مش بيوصل لبيانات أي حساب إلا بطلب دعم صريح من المدرس نفسه ولمدة محدودة ومسجلة.
          </p>
        </section>

        <section className="glass-card p-5 mb-4">
          <h2 className="text-[1rem] font-black mb-2">6. الاستضافة والتخزين والحماية</h2>
          <p className="text-[.85rem] leading-8 mb-0">
            الموقع مستضاف على خدمة استضافة سحابية (Vercel)، وبيانات قواعد البيانات والملفات محفوظة على Supabase بتوفر تشفير أثناء النقل والتخزين، وصلاحيات وصول مقيدة على مستوى الصفوف (RLS) بتربط كل سجل بحساب المدرّس بتاعه — سياسات العزل دي معرّفة ومفعّلة على جداول البيانات، وقراءة بوابات الطلاب بتتم عبر دوال مؤمنة برمز الرابط فقط. الاتصال بالموقع مؤمّن دايماً بـ HTTPS.
          </p>
        </section>

        <section className="glass-card p-5 mb-4">
          <h2 className="text-[1rem] font-black mb-2">7. أدوات التحليل والتتبع</h2>
          <p className="text-[.85rem] leading-8 mb-0">
            مفيش أي أدوات تحليل أو تتبع من أطراف ثالثة شغالة على الموقع — اتشال أي تكامل إحصائي نهائيًا، ومفيش إلاحصائية هترجع تشتغل من غير شريط موافقة صريح منك الأول. مفيش بكسلات تتبع ولا إعلانات ولا مشاركة بيانات مع شبكات إعلانات.
          </p>
        </section>

        <section className="glass-card p-5 mb-4">
          <h2 className="text-[1rem] font-black mb-2">8. الكوكيز والتخزين المحلي</h2>
          <p className="text-[.85rem] leading-8 mb-3">
            المنصة بتستخدم التخزين المحلي في المتصفح (localStorage) بس لحاجات تشغيلية، ومفيش كوكيز إعلانية أو تتبع خالص:
          </p>
          <ul className="text-[.8rem] leading-7 text-fg-muted m-0 p-0 list-none space-y-1">
            <li>• جلسة الدخول الآمنة (رمز تسجيل الدخول) — عشان تفضل مسجل، وبيمسحها تسجيل الخروج.</li>
            <li>• تفضيل المظهر (فاتح/ليلي) ولغة الواجهة (عربي/إنجليزي).</li>
            <li>• تذكّر بيانات الدخول لو اخترت «تذكرني».</li>
            <li>• إعدادات العرض الصغيرة: إسكات الإعلانات الداخلية المقروءة، وإتمام الجولة التعريفية.</li>
            <li>• أحداث الاستخدام المعلّقة محليًا في صفحات التعريف — وبتفضل محلية ومش بتتبعت لأي طرف خارجي.</li>
          </ul>
        </section>

        <section className="glass-card p-5 mb-4">
          <h2 className="text-[1rem] font-black mb-2">9. حقوقك وحذف البيانات</h2>
          <p className="text-[.85rem] leading-8 mb-0">
            تقدر في أي وقت تطلب تصحيح أو حذف بيانات أي طالب — المدرس يقدر يحذف الطالب وسجلاته (حضوره ودرجاته ومدفوعاته) من داخل المنصة مباشرة، وولي الأمر يقدر يطلب ده من المدرس أو مننا على واتساب الدعم. ولو المدرس قرر يسيّر الحساب: يقدر يحذف كل بيانات حسابه (الطلاب والحصص والامتحانات والدرجات) بنفسه من صفحة الإعدادات &gt; الحساب، وبيانات حساب الدخول نفسها بتتحذف نهائيًا بطلب منه على الدعم.
          </p>
        </section>

        <section className="glass-card p-5">
          <h2 className="text-[1rem] font-black mb-2">10. التواصل</h2>
          <p className="text-[.85rem] leading-8 mb-3">
            أي سؤال عن الخصوصية أو بياناتك — كلمنا على واتساب وهنرد بسرعة.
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
