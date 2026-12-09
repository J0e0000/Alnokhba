// /landing-new — prototype landing page (not linked from anywhere, noindex).
// Structure follows leoMirandaa/shadcn-landing-page (Hero + cards, How it works,
// Features, Pricing, FAQ, CTA, Footer), rebuilt RTL with the repo's Tailwind.
// Motion for scroll reveals; useAnimations icons used sparingly (hero accent,
// CTA button, success checks). All copy comes from marketing/pricing.js.
import { useEffect } from 'react'
import { motion, useReducedMotion } from 'motion/react'
import UseAnimations from 'react-useanimations'
import zap from 'react-useanimations/lib/zap'
import send from 'react-useanimations/lib/send'
import checkmark from 'react-useanimations/lib/checkmark'
import { PLANS, TRIAL } from '../marketing/pricing.js'
import { WHATSAPP_URL } from '../marketing/config.js'

const NAVY = '#0B1530'
const GOLD = '#C9A24B'
const CREAM = '#FBF6EA'

const FEATURES = [
  ['ملف كامل لكل طالب', 'مجموعته ونقاطه وسجل حضوره وواجباته، وبحث فوري بالاسم أو الكود.'],
  ['مسار الحصة', 'حضور وتفاعل وواجب وامتحان وتقرير في مساحة واحدة، من غير تنقل بين شاشات.'],
  ['واجبات تتصحح من مكانها', 'وزّع الواجب وتابع حالة كل طالب، وحوّل واجب بالصورة لاختبار تفاعلي.'],
  ['امتحانات ودرجات', 'امتحانات بأقسامها ودرجة قصوى، وامتحانات أونلاين ومتابعة المحاولات.'],
  ['تقارير واتساب لأولياء الأمور', 'بتتبني من البيانات وتراجعها قبل الإرسال.'],
  ['فريق التحليل', 'مراجعة أسبوعية لمؤشرات كل مجموعة بأسباب وخطوات مقترحة.'],
]

const STEPS = [
  ['1', 'ابدأ حسابك', `اسمك وإيميلك وكلمة مرور، من غير بطاقة دفع. التجربة ${TRIAL.days} أيام بكامل المميزات.`],
  ['2', 'ضيف طلابك ومجموعاتك', 'أنشئ مجموعاتك وضيف طلابك دفعة واحدة.'],
  ['3', 'ابدأ أول حصة', 'افتح حصة اليوم وسجّل منها، والتقارير والتحليل بيتكفلوا بنفسهم.'],
]

const FAQS = [
  ['النخبة Edu إيه بالظبط؟', 'منصة عربية للمدرّس: بتدير طلابك ومجموعاتك وواجباتك وامتحاناتك، وبتولّد تقارير واتساب لأولياء الأمور من مكان واحد ومن الموبايل.'],
  ['في تجربة مجانية؟', `أيوه، ${TRIAL.days} أيام بكامل المميزات من غير بطاقة دفع ومن غير تجديد تلقائي. بعدها الحساب بيتوقف مؤقتًا وبياناتك بتفضل محفوظة.`],
  ['الأسعار إزاي؟', '3 باقات: الأساسية 200 جنيه في الشهر حتى 150 طالب، والمتوسطة 300 جنيه من 150 لحد 400 طالب، والمتقدمة 450 جنيه لأكتر من 400 طالب — والتفعيل بيتأكد معاك شخصيًا على واتساب. مفيش دفع أونلاين ولا خصم تلقائي.'],
  ['بياناتي محمية؟', 'كل حساب مفصول على مستوى قاعدة البيانات نفسها، فمحدش غيرك يوصل لبيانات طلابك.'],
]

function Reveal({ children, delay = 0, className = '' }) {
  const reduce = useReducedMotion()
  return (
    <motion.div
      className={className}
      initial={reduce ? false : { opacity: 0, y: 24 }}
      whileInView={{ opacity: 1, y: 0 }}
      viewport={{ once: true, margin: '-60px' }}
      transition={{ duration: 0.5, delay, ease: 'easeOut' }}
    >
      {children}
    </motion.div>
  )
}

function Cta({ children, href = '/?auth=signup', ghost = false, icon = false }) {
  const base = 'inline-flex min-h-14 items-center justify-center gap-2 rounded-2xl px-7 text-base font-bold transition hover:-translate-y-0.5 active:scale-[0.98]'
  const look = ghost
    ? 'border border-white/25 text-white hover:bg-white/10'
    : 'text-[#1D1503] shadow-xl hover:brightness-95'
  return (
    <a href={href} className={`${base} ${look}`} style={ghost ? undefined : { background: GOLD }} {...(href.startsWith('http') ? { target: '_blank', rel: 'noreferrer' } : {})}>
      {icon && <UseAnimations animation={send} size={24} strokeColor="#1D1503" autoplay={false} />}
      {children}
    </a>
  )
}

export default function LandingNew() {
  useEffect(() => {
    document.title = 'النخبة Edu | نموذج الصفحة الجديدة'
    const m = document.createElement('meta')
    m.name = 'robots'
    m.content = 'noindex'
    document.head.appendChild(m)
    return () => m.remove()
  }, [])
  return (
    <div dir="rtl" lang="ar" className="min-h-screen overflow-x-hidden" style={{ background: CREAM, color: NAVY, fontFamily: "'Cairo Variable', 'Cairo', system-ui, sans-serif" }}>
      <header className="sticky top-0 z-30 border-b border-white/10 backdrop-blur" style={{ background: 'rgba(11,21,48,.92)' }}>
        <nav className="mx-auto flex max-w-6xl items-center justify-between px-5 py-3">
          <a href="/" className="flex items-center gap-2 text-lg font-extrabold text-white">
            <img src="/nokhba-mark.svg" alt="" className="h-8 w-8" />
            النخبة Edu
          </a>
          <div className="hidden items-center gap-6 text-sm text-slate-300 md:flex">
            <a href="#features" className="hover:text-white">المميزات</a>
            <a href="#how" className="hover:text-white">إزاي تبدأ</a>
            <a href="#pricing" className="hover:text-white">السعر</a>
            <a href="#faq" className="hover:text-white">أسئلة</a>
          </div>
          <a href="/?auth=signup" className="inline-flex min-h-11 items-center rounded-xl px-4 text-sm font-bold text-[#1D1503]" style={{ background: GOLD }}>ابدأ التجربة</a>
        </nav>
      </header>

      <section className="relative text-white" style={{ background: `radial-gradient(1200px 500px at 80% -10%, #1c2d5e 0%, ${NAVY} 60%)` }}>
        <div className="mx-auto grid max-w-6xl items-center gap-12 px-5 pb-20 pt-16 lg:grid-cols-2 lg:pt-24">
          <Reveal>
            <span className="inline-flex items-center gap-1 rounded-full border px-3 py-1 text-sm font-semibold" style={{ borderColor: GOLD, color: GOLD }}>
              <UseAnimations animation={zap} size={22} strokeColor={GOLD} loop autoplay />
              النخبة Edu · منصة المدرّس العربي
            </span>
            <h1 className="mt-6 text-4xl font-extrabold leading-tight sm:text-6xl">
              شغّل حصصك وطلابك كلهم <span style={{ color: GOLD }}>من مكان واحد.</span>
            </h1>
            <p className="mt-6 max-w-xl text-lg leading-8 text-slate-300">
              الواجبات والامتحانات والحضور وتقارير أولياء الأمور على واتساب، في منصة بسيطة للمدرّس من موبايلك.
            </p>
            <div className="mt-8 flex flex-wrap gap-4">
              <Cta icon>ابدأ التجربة المجانية</Cta>
              <Cta ghost href={WHATSAPP_URL}>كلمنا على واتساب</Cta>
            </div>
            <p className="mt-4 text-sm text-slate-400">{TRIAL.days} أيام مجانًا، من غير بطاقة دفع.</p>
          </Reveal>
          <Reveal delay={0.15}>
            <div className="relative mx-auto max-w-md">
              <div className="rounded-3xl border border-white/10 bg-white/5 p-5 shadow-2xl">
                <div className="mb-4 flex items-center justify-between text-sm text-slate-300">
                  <span>حصة اليوم</span><span style={{ color: GOLD }}>مجموعة الأحد</span>
                </div>
                {['أحمد محمود', 'سارة علي', 'يوسف حسن'].map((n, i) => (
                  <div key={n} className="mb-2 flex items-center justify-between rounded-xl bg-white/5 px-4 py-3">
                    <span>{n}</span>
                    <span className="rounded-full px-3 py-1 text-xs font-bold text-[#1D1503]" style={{ background: i === 2 ? '#e5d3a1' : GOLD }}>{i === 2 ? 'متأخر' : 'حاضر'}</span>
                  </div>
                ))}
                <div className="mt-4 rounded-xl border border-dashed border-white/20 px-4 py-3 text-sm text-slate-300">تقرير ولي الأمر جاهز للمراجعة قبل الإرسال</div>
              </div>
              <p className="mt-2 text-center text-xs text-slate-500">مثال توضيحي بأسماء وهمية</p>
            </div>
          </Reveal>
        </div>
      </section>

      <section id="features" className="mx-auto max-w-6xl px-5 py-20">
        <Reveal><h2 className="text-3xl font-extrabold sm:text-4xl">كل اللي محتاجه في الحصة، <span style={{ color: '#977529' }}>في مكان واحد</span></h2></Reveal>
        <div className="mt-10 grid gap-5 sm:grid-cols-2 lg:grid-cols-3">
          {FEATURES.map(([t, d], i) => (
            <Reveal key={t} delay={i * 0.06}>
              <div className="h-full rounded-2xl border bg-white p-6 shadow-sm" style={{ borderColor: '#eadfc2' }}>
                <div className="mb-3 h-1.5 w-10 rounded-full" style={{ background: GOLD }} />
                <h3 className="text-lg font-bold">{t}</h3>
                <p className="mt-2 leading-7 text-slate-600">{d}</p>
              </div>
            </Reveal>
          ))}
        </div>
      </section>

      <section id="how" className="text-white" style={{ background: NAVY }}>
        <div className="mx-auto max-w-6xl px-5 py-20">
          <Reveal><h2 className="text-3xl font-extrabold sm:text-4xl">تبدأ في <span style={{ color: GOLD }}>3 خطوات</span></h2></Reveal>
          <div className="mt-10 grid gap-5 md:grid-cols-3">
            {STEPS.map(([n, t, d], i) => (
              <Reveal key={n} delay={i * 0.1}>
                <div className="h-full rounded-2xl border border-white/10 bg-white/5 p-6">
                  <div className="mb-4 flex h-11 w-11 items-center justify-center rounded-full text-lg font-extrabold text-[#1D1503]" style={{ background: GOLD }}>{n}</div>
                  <h3 className="text-lg font-bold">{t}</h3>
                  <p className="mt-2 leading-7 text-slate-300">{d}</p>
                </div>
              </Reveal>
            ))}
          </div>
        </div>
      </section>

      <section id="pricing" className="mx-auto max-w-6xl px-5 py-20">
        <Reveal><h2 className="text-center text-3xl font-extrabold sm:text-4xl">3 باقات واضحة، من غير مفاجآت</h2></Reveal>
        <Reveal delay={0.1}>
          <p className="mx-auto mt-4 max-w-2xl text-center leading-7 text-slate-600">
            الأساسية 200 جنيه حتى 150 طالب، والمتوسطة 300 جنيه لحد 400 طالب، والمتقدمة 450 جنيه لأكتر من كده — والتفعيل بيتأكد معاك شخصيًا على واتساب.
          </p>
        </Reveal>
        <div className="mt-12 grid gap-5 md:grid-cols-3">
          {PLANS.map((p, i) => (
            <Reveal key={p.id} delay={i * 0.08}>
              <div
                className="flex h-full flex-col rounded-3xl border-2 bg-white p-7 shadow-lg"
                style={p.highlighted ? { borderColor: GOLD } : { borderColor: '#eadfc2' }}
              >
                <div className="flex items-center justify-between">
                  <h3 className="text-xl font-extrabold">{p.name}</h3>
                  {p.highlighted && (
                    <span className="rounded-full px-3 py-1 text-xs font-black text-[#1D1503]" style={{ background: GOLD }}>الأشهر</span>
                  )}
                </div>
                <p className="mt-1.5 text-sm text-slate-600">{p.who}</p>
                <div className="mt-4 flex items-baseline gap-1.5">
                  <span className="text-4xl font-extrabold" style={{ color: '#977529' }}>{p.monthlyPrice}</span>
                  <span className="text-slate-600">جنيه / شهر</span>
                </div>
                <p className="mt-1.5 text-sm font-bold text-slate-700">{p.studentLimit}</p>
                <ul className="mt-5 flex-1 space-y-2.5">
                  {p.capabilities.map((c) => (
                    <li key={c} className="flex items-start gap-2 text-slate-700">
                      <span className="mt-0.5 shrink-0"><UseAnimations animation={checkmark} size={24} strokeColor="#977529" /></span>
                      <span className="leading-6">{c}</span>
                    </li>
                  ))}
                </ul>
                {p.notIncluded && (
                  <p className="mt-4 text-xs leading-5 text-slate-500">مش فيها: {p.notIncluded.join(' · ')}</p>
                )}
                <div className="mt-6"><Cta>ابدأ التجربة</Cta></div>
              </div>
            </Reveal>
          ))}
        </div>
        <Reveal delay={0.2}>
          <p className="mt-8 text-center text-sm text-slate-500">
            تجربة مجانية {TRIAL.days} أيام بكل المميزات من غير بطاقة دفع — مفيش دفع أونلاين ولا تجديد تلقائي.
          </p>
        </Reveal>
      </section>

      <section id="faq" className="mx-auto max-w-3xl px-5 pb-20">
        <Reveal><h2 className="text-3xl font-extrabold sm:text-4xl">أسئلة شائعة</h2></Reveal>
        <div className="mt-8 space-y-3">
          {FAQS.map(([q, a]) => (
            <Reveal key={q}>
              <details className="group rounded-2xl border bg-white p-5" style={{ borderColor: '#eadfc2' }}>
                <summary className="cursor-pointer list-none text-lg font-bold">{q}</summary>
                <p className="mt-3 leading-7 text-slate-600">{a}</p>
              </details>
            </Reveal>
          ))}
        </div>
      </section>

      <section className="text-white" style={{ background: NAVY }}>
        <div className="mx-auto max-w-4xl px-5 py-16 text-center">
          <Reveal>
            <h2 className="text-3xl font-extrabold sm:text-4xl">جرّب النخبة Edu مع طلابك <span style={{ color: GOLD }}>النهارده</span></h2>
            <div className="mt-8 flex flex-wrap justify-center gap-4">
              <Cta icon>ابدأ التجربة المجانية</Cta>
              <Cta ghost href={WHATSAPP_URL}>كلمنا على واتساب</Cta>
            </div>
          </Reveal>
        </div>
        <footer className="border-t border-white/10 px-5 py-6 text-center text-sm text-slate-400">
          <a href="/privacy" className="mx-3 hover:text-white">الخصوصية</a>
          <a href="/terms" className="mx-3 hover:text-white">الشروط</a>
          <a href="/refund" className="mx-3 hover:text-white">الاسترداد</a>
        </footer>
      </section>
    </div>
  )
}
