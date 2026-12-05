// ═══════════════════════════════════════════════════════════════════════════
// PUBLIC PRICING PAGE — 2026-12 model (owner decision, relay #19 item 3):
// «تبدأ من 200 جنيه» + WhatsApp contact — package tiers are NOT settled yet,
// so this page lists the packages with what each includes but NO per-package
// prices and NO other numbers. Final pricing is confirmed personally on
// WhatsApp. The unified-model source (../pricing.js) still feeds the landing
// and trial surfaces and is intentionally left untouched.
// ═══════════════════════════════════════════════════════════════════════════
import MarketingLayout, { SectionHead, TrialCta, WaCta, FaqList } from '../MarketingLayout.jsx'
import { useSeo, faqSchema, breadcrumbSchema } from '../seo.js'
import { SCREENS } from '../config.js'

// Every feature line below is verified in the product code — nothing invented.
const PACKAGES = [
  {
    id: 'teacher',
    name: 'باقة المدرّس',
    who: 'للمدرّس الفردي اللي بيشيل شغل السنة كلها لوحده',
    includes: [
      'طلاب ومجموعات بلا حد — ملف كامل لكل طالب',
      'الحصص والحضور: بلمسة واحدة أو بمسح QR',
      'الواجبات: توزيع وتصحيح ومتابعة من مكان واحد',
      'الامتحانات والدرجات بأقسامها + امتحانات أونلاين',
    ],
  },
  {
    id: 'center',
    name: 'باقة السنتر',
    who: 'للسنتر اللي عنده فريق شغل وأولياء أمور بيتابعوا',
    includes: [
      'كل مميزات باقة المدرّس',
      'تقارير واتساب لأولياء الأمور — مراجعة قبل الإرسال',
      'بوابة الطالب وولي الأمر برابط QR — من غير كلمة سر',
      'حسابات مساعدين لفريق الشغل + إشعارات لحظية',
    ],
  },
  {
    id: 'academy',
    name: 'باقة الأكاديمية',
    who: 'للأكاديمية اللي محتاجة تشوف الصورة الكاملة أسبوعيًا',
    includes: [
      'كل مميزات باقة السنتر',
      'فريق التحليل: مراجعة أسبوعية لمؤشرات كل مجموعة',
      'تخصيص هوية المركز: الاسم والشعار والألوان',
      'تطبيق موبايل (PWA) لفريق الشغل وولي الأمر',
    ],
  },
]

const PRICE_FAQS = [
  ['إزاي بتحسبوا السعر؟', 'السعر بيبدأ من حد أدنى واضح، وبيتأكد معك شخصيًا على واتساب حسب حجم شغلك قبل أي دفع — مفيش حساب معادلات ولا تجديد تلقائي.'],
  ['هل في تجربة مجانية؟', 'أيوه — تجربة مجانية بكامل المميزات (طلاب، حصص، حضور، واجبات، امتحانات، تقارير، تحليلات)، من غير بطاقة دفع ومن غير تجديد تلقائي. جرب المنصة على بيانات مركزك الحقيقية قبل أي قرار.'],
  ['هل محتاج بطاقة دفع؟', 'لا. إنشاء الحساب بيحتاج الاسم ورقم الواتساب والإيميل وكلمة مرور بس، ومفيش أي وسيلة دفع مرتبطة بالحساب. التفعيل والتجديد بيتم بعد تأكيدك على واتساب.'],
  ['إيه اللي بيحصل بعد انتهاء التجربة؟', 'الحساب بيتوقف مؤقتًا — مش حذف. بياناتك تفضل محفوظة ومش بتتحذف تلقائيًا أبدًا، ولو قررت تكمل بتفعّل اشتراكك على واتساب وكل حاجة ترجع زي ما هي.'],
  ['في حد أدنى أو أقصى للطلاب؟', 'لا — مفيش حد لعدد الطلاب النشطين: مدرّس بخمسة طلاب وأكاديمية بآلاف بنفس المنصة وبنفس المميزات.'],
  ['في باقة للدفع السنوي؟', 'لو تحب تدفع بنظام سنوي أو مؤسسي، كلمنا على واتساب وهنتفق على الشرط المناسب — من غير أي التزام لحد ما تتأكد بنفسك.'],
]

// Exported for the build-time prerender (scripts/prerender.mjs).
export const SEO = {
  title: 'الأسعار — تبدأ من 200 جنيه | نظام إدارة المركز التعليمي | النخبة',
  description: 'باقات نظام إدارة المركز التعليمي من النخبة — طلاب ومجموعات، حصص وحضور، واجبات وامتحانات، تقارير واتساب، وبوابة طالب QR. الأسعار تبدأ من 200 جنيه والتأكيد النهائي بيتم على واتساب، بدون بطاقة دفع وبدون تجديد تلقائي.',
  path: '/pricing',
  image: SCREENS.reports,
  jsonLd: [faqSchema(PRICE_FAQS), breadcrumbSchema([{ name: 'الرئيسية', path: '/' }, { name: 'الأسعار', path: '/pricing' }])],
}

export default function PricingPage() {
  useSeo(SEO)
  return (
    <MarketingLayout active="/pricing">
      <section className="mx-auto max-w-7xl px-5 pb-10 pt-14 sm:px-8">
        <span className="lp-eyebrow">الأسعار</span>
        <h1 className="mt-5 max-w-3xl text-4xl font-black leading-[1.2] tracking-tight sm:text-5xl">
          تبدأ من 200 جنيه — وبالتفاصيل بتتأكد معك شخصيًا.
        </h1>
        <p className="mt-5 max-w-2xl text-base leading-8 text-slate-300">
          اختار الباقة اللي تشبه شغلك، وكلمنا على واتساب: بنأكد معاك السعر النهائي حسب حجم مركزك، ومن غير بطاقة دفع ومن غير تجديد تلقائي.
        </p>
        <div className="mt-7 flex flex-wrap items-center gap-4">
          <WaCta big label="اتفق على سعرك على واتساب" source="pricing-hero" />
          <TrialCta big source="pricing-hero" />
        </div>
      </section>

      <section className="mx-auto max-w-7xl px-5 sm:px-8" aria-label="الباقات">
        <SectionHead eyebrow="الباقات" title="كل باقة بتشتغل نفس المنصة — الفرق في حجم الشغل اللي بتحتاجه." />
        <div className="mt-10 grid gap-5 lg:grid-cols-3">
          {PACKAGES.map((p) => (
            <div key={p.id} className="relative flex flex-col rounded-3xl border border-nk-300/45 bg-gradient-to-b from-nk-400/[0.10] to-white/[0.03] p-7 shadow-2xl shadow-nk-500/10">
              <h2 className="text-xl font-black">{p.name}</h2>
              <p className="mt-1.5 text-sm leading-6 text-slate-400">{p.who}</p>
              <p className="mt-4 inline-flex w-fit rounded-xl border border-white/10 bg-[#0B1F3A]/60 px-3.5 py-2 text-xs font-bold text-[#D3B36B]">
                السعر بيتأكد على واتساب حسب حجم شغلك
              </p>
              <ul className="mt-5 flex-1 space-y-3">
                {p.includes.map((c) => (
                  <li key={c} className="flex items-start gap-2.5 text-sm leading-6 text-slate-200">
                    <span className="mt-1.5 h-1.5 w-1.5 shrink-0 rounded-full bg-[#C9A24B]" aria-hidden="true" /> {c}
                  </li>
                ))}
              </ul>
              <WaCta className="mt-7" label={`اسأل عن ${p.name}`} source={`pricing-${p.id}`} />
            </div>
          ))}
        </div>
        <p className="mt-6 text-center text-xs text-slate-400">
          كل الباقات بتشغّل نفس المنصة بكامل مميزاتها الأساسية — التفاصيل النهائية لكل باقة والسعر بتتأكد معك شخصيًا على واتساب قبل أي دفع.
        </p>
      </section>

      <section className="mx-auto max-w-3xl px-5 pb-16 sm:px-8">
        <SectionHead center eyebrow="أسئلة الأسعار" title="كل اللي محتاج تعرفه قبل ما تبدأ." />
        <div className="mt-10"><FaqList faqs={PRICE_FAQS} source="pricing" /></div>
      </section>

      <section className="mx-auto max-w-7xl px-5 pb-20 sm:px-8">
        <div className="grid gap-4 rounded-3xl border border-white/10 bg-white/[0.04] p-7 sm:grid-cols-3 sm:p-9">
          {[
            ['من غير بطاقة', 'التجربة المجانية مش محتاجة أي وسيلة دفع — حسابك بيفتح بإيميل وكلمة مرور.'],
            ['من غير تجديد تلقائي', 'مفيش خصم تلقائي ولا التزام صامت: أي دفع بيتم بعد ما تتأكد بنفسك على واتساب.'],
            ['الحساب بيتوقف — مش بيتشال', 'لو انتهت التجربة وملّكشت، حسابك بيتوقف مؤقتًا وبياناتك تفضل محفوظة ومش بتتحذف — الرجعة بترجّع كل حاجة زي ما هي.'],
          ].map(([t, d]) => (
            <div key={t}>
              <h3 className="font-black text-[#D3B36B]">{t}</h3>
              <p className="mt-2 text-sm leading-7 text-slate-300/90">{d}</p>
            </div>
          ))}
        </div>
        <div className="mt-10 flex flex-wrap justify-center gap-4">
          <TrialCta big source="pricing-bottom" />
          <WaCta big source="pricing-bottom" />
        </div>
      </section>
    </MarketingLayout>
  )
}
