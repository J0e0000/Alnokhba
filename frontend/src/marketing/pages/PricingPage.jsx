// ═══════════════════════════════════════════════════════════════════════════
// PUBLIC PRICING PAGE — 2026-12 3-tier model (owner decision): exact prices
// published — الأساسي 200 / الأوسط 300 / الأخير 450. Every tier, price and
// feature line comes from ../pricing.js (the single source of truth) — no
// numbers hard-coded here. Activation stays WhatsApp-confirmed (no gateway).
// ═══════════════════════════════════════════════════════════════════════════
import MarketingLayout, { SectionHead, TrialCta, WaCta, FaqList } from '../MarketingLayout.jsx'
import { useSeo, faqSchema, breadcrumbSchema } from '../seo.js'
import { PLANS, formatPrice } from '../../marketing/pricing.js'
import { SCREENS } from '../config.js'

const PRICE_FAQS = [
  ['إزاي بتحسبوا السعر؟', 'السعر مرتبط بعدد طلابك: الأساسية 200 جنيه في الشهر حتى 150 طالب، والمتوسطة 300 جنيه من 150 لحد 400 طالب، والمتقدمة 450 جنيه لأكتر من 400 — وبيتأكد معك شخصيًا على واتساب قبل أي دفع، من غير تجديد تلقائي.'],
  ['هل في تجربة مجانية؟', 'أيوه — تجربة مجانية 7 أيام بكامل المميزات (طلاب، حصص، حضور، واجبات، امتحانات، تقارير، تحليلات)، من غير بطاقة دفع ومن غير تجديد تلقائي. جرب المنصة على بياناتك الحقيقية قبل أي قرار.'],
  ['هل محتاج بطاقة دفع؟', 'لا. إنشاء الحساب بيحتاج الاسم ورقم الواتساب والإيميل وكلمة مرور بس، ومفيش أي وسيلة دفع مرتبطة بالحساب. التفعيل والتجديد بيتم بعد تأكيدك على واتساب.'],
  ['إيه اللي بيحصل بعد انتهاء التجربة؟', 'الحساب بيتوقف مؤقتًا — مش حذف. بياناتك تفضل محفوظة ومش بتتحذف تلقائيًا أبدًا، ولو قررت تكمل بتفعّل اشتراكك على واتساب وكل حاجة ترجع زي ما هي.'],
  ['في حد أقصى للطلاب؟', 'أيوه — حسب الباقة: الأساسية لحد 150 طالب، والمتوسطة من 150 لحد 400 طالب، والمتقدمة لأي عدد أكتر من 400. ولو طلابك زادوا، بنقلّك للباقة الأعلى من غير ما تضيع أي بيانات.'],
  ['أقدر أنقل من باقة لباقة؟', 'أي وقت — لو طلابك زادوا أو قلّوا بننقلك للباقة المناسبة على واتساب، وكل بياناتك وإعداداتك بتفضل زي ما هي.'],
]

// Exported for the build-time prerender (scripts/prerender.mjs).
export const SEO = {
  title: 'الأسعار — من 200 جنيه في الشهر | النخبة Edu',
  description: 'باقات النخبة Edu للمدرّس: الأساسية 200 جنيه حتى 150 طالب، المتوسطة 300 جنيه حتى 400 طالب وشامل كل الامتحانات، والمتقدمة 450 جنيه لأكتر من 400 طالب (واجبات بالذكاء الاصطناعي، فريق التحليل، حسابات مساعدين، تطبيق موبايل بهويتك). تجربة مجانية 7 أيام بدون بطاقة دفع وبدون تجديد تلقائي — التفعيل على واتساب.',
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
          تبدأ من 200 جنيه في الشهر — والباقة على قد طلابك.
        </h1>
        <p className="mt-5 max-w-2xl text-base leading-8 text-slate-300">
          3 باقات واضحة: الأساسية 200 جنيه حتى 150 طالب، والمتوسطة 300 جنيه لحد 400 طالب، والمتقدمة 450 جنيه لأكتر من كده. اختار باقتك وكلمنا على واتساب: بنأكد التفعيل معاك شخصيًا، من غير بطاقة دفع ومن غير تجديد تلقائي.
        </p>
        <div className="mt-7 flex flex-wrap items-center gap-4">
          <WaCta big label="اتفق على باقتك على واتساب" source="pricing-hero" />
          <TrialCta big source="pricing-hero" />
        </div>
      </section>

      <section className="mx-auto max-w-7xl px-5 sm:px-8" aria-label="الباقات">
        <SectionHead eyebrow="الباقات" title="كل باقة بتشتغل نفس المنصة — الفرق في عدد الطلاب والمميزات اللي محتاجها." />
        <div className="mt-10 grid gap-5 lg:grid-cols-3">
          {PLANS.map((p) => (
            <div key={p.id} className={`relative flex flex-col rounded-3xl border p-7 shadow-2xl shadow-nk-500/10 ${p.highlighted ? 'border-[#C9A24B]/60 bg-gradient-to-b from-[#C9A24B]/[0.12] to-white/[0.03]' : 'border-nk-300/45 bg-gradient-to-b from-nk-400/[0.10] to-white/[0.03]'}`}>
              <div className="flex items-center gap-3">
                <h2 className="text-xl font-black">{p.name}</h2>
                {p.highlighted && <span className="rounded-full border border-[#C9A24B]/40 bg-[#C9A24B]/10 px-2.5 py-1 text-[.62rem] font-black text-[#D3B36B]">الأشهر</span>}
              </div>
              <p className="mt-1.5 text-sm leading-6 text-slate-400">{p.who}</p>
              <p className="mt-4 inline-flex w-fit items-baseline gap-1.5 rounded-xl border border-white/10 bg-[#0B1F3A]/60 px-3.5 py-2">
                <span className="text-2xl font-black text-[#D3B36B]">{formatPrice(p)}</span>
              </p>
              <p className="mt-2 text-sm font-bold text-slate-300">{p.studentLimit}</p>
              <ul className="mt-5 flex-1 space-y-3">
                {p.capabilities.map((c) => (
                  <li key={c} className="flex items-start gap-2.5 text-sm leading-6 text-slate-200">
                    <span className="mt-1.5 h-1.5 w-1.5 shrink-0 rounded-full bg-[#C9A24B]" aria-hidden="true" /> {c}
                  </li>
                ))}
              </ul>
              {p.notIncluded && (
                <p className="mt-4 text-xs leading-5 text-slate-400">مش فيها: {p.notIncluded.join(' · ')}</p>
              )}
              <WaCta className="mt-7" label={`فعّل ${p.name} على واتساب`} source={`pricing-${p.id}`} />
            </div>
          ))}
        </div>
        <p className="mt-6 text-center text-xs text-slate-400">
          كل الباقات بتشغّل نفس المنصة — مفيش دفع أونلاين ولا تجديد تلقائي: التفعيل والتجديد والتنقل بين الباقات بيتأكد معك شخصيًا على واتساب قبل أي دفع.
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
