import Icon, { hasIcon } from '../components/icons'
import { useEffect, useRef, useState } from 'react'
import { animate, useAnimeScope } from '../lib/animeMotion'
import { setSeo, faqSchema, softwareAppSchema, websiteSchema, orgSchema } from '../marketing/seo.js'
import { WHATSAPP_URL, SCREENS, track } from '../marketing/config.js'
import { PLANS, TRIAL, formatPrice, fmtAr } from '../marketing/pricing.js'
import { FaqList } from '../marketing/MarketingLayout.jsx'

// ═══════════════════════════════════════════════════════════════════════════
// LANDING — simplified conversion architecture (Arabic-first, RTL).
// Task 39 redesign: 17 long sections → 13 tight ones. One workflow story,
// real screenshots kept, redundant step-lists merged (WORKFLOW+TEACHER_FLOW
// → one 4-step path; AUDIENCE dropped — covered by OWNER + FAQ). Every
// claim stays owner-set/verified: no testimonials, no invented metrics.
// ═══════════════════════════════════════════════════════════════════════════

// Owner-set speed stats — the teacher's saved time.
const STATS = [
  { value: 85, suffix: '%', label: 'وقت أقل في إرسال التقارير', note: 'التقرير بيتولد من بيانات الحصة تلقائيًا' },
  { value: 92, suffix: '%', label: 'متابعة أدق مع أولياء الأمور', note: 'كل طالب برسالته الصح: حضوره وواجبه ونتيجته' },
  { value: 10, suffix: ' أضعاف', label: 'أسرع من الطريقة اليدوية', note: 'من غير نسخ ولصق ولا كتابة يدوية' },
  { value: 60, suffix: ' ثانية', label: 'حضور مجموعة كاملة', note: 'لمسة لكل طالب والحفظ التلقائي فوري' },
]

const PROBLEMS = [
  ['▤', 'البيانات متفرقة', 'الحضور في دفتر، والطلاب في ملف Excel عند كل مدرّس بنسخة مختلفة — ومحدش عارف أنهي النسخة الصح.'],
  ['send', 'التواصل يدوي ومتعِب', 'رسايل واتساب واحدة واحدة، وتقارير بتتجمع إيدويًا آخر كل أسبوع — ومفيش حاجة بتوثّق إيه اللي اتبعت فعلاً.'],
  ['clock', 'الصورة الكاملة غايبة', 'مين دفع، ومين تأخر، ومين مستواه نازل — كل سؤال من دول بياخد وقت، والمشاكل المهمة بتظهر متأخرة.'],
]

// ONE connected workflow (merged the old 8-step + 7-step lists into 4).
const WORKFLOW = [
  ['سجّل الحضور', 'لمسة لكل طالب أو مسح QR — حفظ تلقائي فوري.'],
  ['تفاعل وواجب', 'نقاط وملاحظات وحالة واجب لكل طالب في نفس الشاشة.'],
  ['امتحان ودرجات', 'درجات بأقسام أو امتحان منفصل — بيقيّس الجزء اللي اتشرح.'],
  ['التقرير يتبعت', 'بيتبنى تلقائيًا من بيانات الحصة — تراجعه وتبعته لأولياء الأمور.'],
]

const FEATURES = [
  ['users', 'إدارة الطلاب', 'ملف كامل لكل طالب: مجموعته ونقاطه وسجل حضوره وواجباته — وبحث فوري بالاسم أو الكود.'],
  ['layout-dashboard', 'مسار الحصة', 'حضور وتفاعل وواجب وامتحان وتقرير في مساحة واحدة — من غير تنقل بين شاشات.'],
  ['check', 'الحضور والغياب', 'لمسة لكل طالب أو مسح QR، وقاعدة أسبوع موحدة من الجمعة للخميس لكل مجموعاتك.'],
  ['pencil', 'الواجبات والامتحانات', 'حالات واجب واضحة، وامتحانات بدرجة قصوى وسلم تقديرات تخصصه زي ما تحب.'],
  ['send', 'التقارير وواتساب', 'تقارير أولياء أمور بتتبنى تلقائيًا من البيانات — وتبعتها بقائمة منظمة بتكمّل لو اتقطعت.'],
  ['sparkles', 'فريق التحليل', 'مراجعة أسبوعية بترصد الأنماط المهمة بس — بأرقامها وسببها وخطتها المقترحة.'],
]

const OWNER_POINTS = [
  ['صورة لحظية', 'الحضور والواجبات والنتايج محدثة أول بأول — من غير ما تستدعي حد.'],
  ['متابعة بلا لاحقة', 'كل مدرّس شغال في مساحته، والبيانات بتتجمع عندك تلقائيًا.'],
  ['تقارير جاهزة', 'تقرير أي طالب أو مجموعة بضغطة — للمعاينة أو لأولياء الأمور.'],
  ['تحليل أسبوعي', 'ملخص بيقولك الوضع عامل إزاي وأنهي نقاط تستاهل تدخلك.'],
]

const HOW = [
  ['1', 'ابدأ حسابك', 'اسمك وإيميلك وكلمة مرور — من غير بطاقة دفع. التجربة المجانية 7 أيام بكامل المميزات.'],
  ['2', 'جهّز بياناتك', 'أنشئ مجموعاتك، ضيف طلابك دفعة واحدة، واضبط جدول الأسبوع — في جلسة واحدة.'],
  ['3', 'شغّل مجموعاتك', 'افتح حصة اليوم وسجّل الشغل منه — والتقارير والتحليل بيتكفلوا بنفسهم.'],
]

const FAQS = [
  ['النخبة إيه بالظبط؟', 'منصة عربية للمدرّس وطلابه: بتدير الطلاب والمجموعات ومسار الحصة (حضور، تفاعل، واجب، امتحان) وبتولد تقارير واتساب لأولياء الأمور وبتعمل مراجعة أسبوعية لأداء كل مجموعة — كل ده من مكان واحد ومن الموبايل.'],
  ['لِمين مناسبة؟', 'لأي حد بيدير مجموعة طلاب أو أكتر: مدرّس خصوصي بقائمة بتطول، أكاديمية بمجموعات كتير، أو مدير أكاديمي بيدير فريق مدرسين.'],
  ['الأسعار كام؟', '3 باقات واضحة: الأساسي 200 جنيه في الشهر حتى 150 طالب، والأوسط 300 جنيه من 150 لحد 400 طالب، والأخير 450 جنيه لأكتر من 400 طالب — والتفعيل بيتأكد معك شخصيًا على واتساب، ومفيش رسوم مخفية. وإدارة الفروع المتعددة قيد التطوير (قريبًا).'],
  ['المدرسين بيشتغلوا من الموبايل؟', 'أيوه — المنصة مصممة للموبايل أولاً: كل شاشة من الحضور للتقارير شغالة بكفاءة على الهاتف، وتقدر تضيفها للشاشة الرئيسية كتطبيق.'],
  ['أقدر أنقل طلابي الحاليين؟', 'أيوه — ضيفهم دفعة واحدة من شاشة الإضافة السريعة (اسم ورقم اختياري لكل طالب). الإضافة السريعة بتنقل الصف كامل في دقايق من غير أي ملفات وسيطة.'],
  ['في تجربة مجانية؟', `أيوه — ${fmtAr(TRIAL.days)} يوم بكامل المميزات الأساسية، من غير بطاقة دفع ومن غير تجديد تلقائي. وبعد التجربة الحساب بيتوقف مؤقتًا (مش حذف) وبياناتك تفضل محفوظة ومش بتتحذف. شوف صفحة التجربة المجانية للتفاصيل.`],
  ['الأسعار إزاي؟', 'الأساسي 200 جنيه في الشهر (حتى 150 طالب)، والأوسط 300 جنيه (من 150 لحد 400 طالب وشامل كل الامتحانات)، والأخير 450 جنيه (أكتر من 400 طالب: واجبات تتصحح من مكانها وتتحول لاختبار تفاعلي بالذكاء الاصطناعي، فريق التحليل الأسبوعي، حسابات مساعدين، تطبيق موبايل بهويتك) — والتفعيل بيتأكد معك شخصيًا على واتساب. مفيش دفع أونلاين ولا خصم صامت.'],
  ['بياناتي وطلابي محمية إزاي؟', 'كل حساب مفصول على مستوى صفوف قاعدة البيانات نفسها (RLS): محدش غيرك يقدر يوصل ببياناتك وبيانات طلابك حتى لو غيّر روابط في الطلب — السيرفر هو اللي بيرفض، مش الواجهة.'],
  ['أقدر ألغي؟', 'أي وقت — مفيش عقد ولا التزام. وبما إن مفيش تجديد تلقائي، مجرد ما ما تكملش الدفع الحساب بيتوقف مؤقتًا وبياناتك تفضل محفوظة ومش بتتحذف — والرجعة بترجّع كل حاجة زي ما هي.'],
]

// ── Small building blocks ──────────────────────────────────────────────────
// B11 tagline reveal: كل كلمة بتتفعل لوحدها لما تعدي خط التفعيل أثناء
// التمرير (IntersectionObserver) — من غير أي scroll listener يدوي.
const TAGLINE = 'الحصة بتتسجل مرة واحدة… والتقرير بيوصل أهالي كل طالب.'
function TaglineReveal() {
  const ref = useRef(null)
  useEffect(() => {
    const el = ref.current
    if (!el) return undefined
    const words = el.querySelectorAll('.lp-word')
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
      words.forEach((w) => w.classList.add('lp-word-on'))
      return undefined
    }
    const io = new IntersectionObserver((entries) => {
      entries.forEach((entry) => {
        if (entry.isIntersecting) {
          entry.target.classList.add('lp-word-on')
          io.unobserve(entry.target)
        }
      })
    }, { rootMargin: '0px 0px -30% 0px' })
    words.forEach((w) => io.observe(w))
    return () => io.disconnect()
  }, [])
  return (
    <section aria-label="جوهر المنصة" className="px-5 py-16 sm:px-8 sm:py-24">
      <h2 ref={ref} className="mx-auto max-w-2xl text-center text-4xl font-bold leading-10 sm:text-5xl sm:leading-none">
        {TAGLINE.split(' ').map((w, i) => (
          <span key={i} className="lp-word" style={{ transitionDelay: `${Math.min(i * 45, 360)}ms` }}>{w}{' '}</span>
        ))}
      </h2>
    </section>
  )
}

// تحديث نوفمبر 2026 — كل حاجة هنا نزلت فعلًا على المنصة (شيلة تحديث نوفمبر).
const UPDATES = [
  ['users', 'مجموعة بمعادين', 'أي مجموعة تقدر يكون ليها أكتر من موعد أسبوعي بأيام مختلفة — وبتظهر في كل أيامها على الشاشة الرئيسية بميعاد سلوكها.'],
  ['refresh', 'دمج ذكي لمجموعتين', 'بتختار المجموعة الهدف، والمنصة بتسألك: نفس الوقت ولا كل مجموعة بموعدها؟ — والداتا كلها بتنتقل دفعة واحدة بأمان.'],
  ['check', 'توحيد الطلاب المكررين', 'الطالب الموجود في المجموعتين (بنفس الرقم أو الاسم) بيتوحد في سجل واحد بنفس درجاته وحضوره وواجباته — من غير تكرار ولا درجة بتضيع.'],
  ['layout-dashboard', 'حصة واحدة بمعادين', 'نفس الدرس بيتلقى في أكتر من تاريخ؟ ضيف مواعيد إضافية للحصة، والحضور بيتطابق معاها أوتوماتيك.'],
  ['menu', 'قائمة سريعة بالضغط المطول', 'زر الفأرة الأيمن على الكمبيوتر أو ضغطة مطولة على الموبايل على أي طالب أو مجموعة أو بطاقة حصة — وكل الإجراءات قدامك فورًا.'],
  ['layers', 'تحديد جماعي ونسخ الأرقام', 'حدد أي عدد من الطلاب فيظهر شريط الإجراءات: تعيين مجموعة، رسايل جماعية، ونسخ أرقام الهواتف بنقرة واحدة.'],
]
function Counter({ value, suffix = '' }) {
  const ref = useRef(null)
  const [shown, setShown] = useState(0)
  useEffect(() => {
    const el = ref.current
    if (!el) return undefined
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) { setShown(value); return undefined }
    let raf = 0
    let started = false
    const run = () => {
      const t0 = performance.now()
      const tick = (t) => {
        const p = Math.min(1, (t - t0) / 1100)
        setShown(Math.round(value * (1 - Math.pow(1 - p, 3))))
        if (p < 1) raf = requestAnimationFrame(tick)
      }
      raf = requestAnimationFrame(tick)
    }
    const io = new IntersectionObserver((entries) => {
      if (entries.some((e) => e.isIntersecting) && !started) { started = true; run(); io.disconnect() }
    }, { threshold: 0.4 })
    io.observe(el)
    return () => { io.disconnect(); cancelAnimationFrame(raf) }
  }, [value])
  return <span ref={ref}>{String(shown)}{suffix}</span>
}

function SectionHead({ eyebrow, title, sub, center = false }) {
  return (
    <div className={`lp-section-head max-w-2xl ${center ? 'mx-auto text-center' : ''}`}>
      <span className="lp-eyebrow">{eyebrow}</span>
      <h2 className="mt-4 text-3xl font-bold leading-9 sm:text-4xl sm:leading-10">{title}</h2>
      {sub && <p className="mt-4 text-lg leading-7 text-slate-300/90">{sub}</p>}
    </div>
  )
}

function Shot({ s, alt, className = '', priority = false }) {
  return (
    <img
      src={s.src} width={s.w} height={s.h} alt={alt}
      loading={priority ? 'eager' : 'lazy'} decoding="async"
      className={`rounded-2xl border border-white/10 bg-white shadow-2xl shadow-black/40 ${className}`}
    />
  )
}

const signup = () => '/?auth=signup'

// Homepage SEO — exported so the build-time prerender (scripts/prerender.mjs)
// injects the exact same head tags + JSON-LD into the static HTML.
export const SEO = {
  title: 'النخبة — كل شغل المدرّس مع طلابه في مكان واحد | النخبة Edu',
  description: 'منصة عربية للمدرّس: الطلاب والحصص والحضور والواجبات والامتحانات وتقارير واتساب لأولياء الأمور وتحليل أسبوعي — من الموبايل. تجربة مجانية 7 أيام بدون بطاقة.',
  path: '/',
  image: SCREENS.dashboard,
  jsonLd: [orgSchema, websiteSchema, softwareAppSchema, faqSchema(FAQS)],
}

export default function LandingPage({ onLogin, onSignup }) {
  const root = useRef(null)
  useEffect(() => {
    const cleanup = setSeo(SEO)
    return cleanup
  }, [])
  // Above-the-fold pieces animate on mount; everything below the fold uses
  // IntersectionObserver reveals (B7) — rise 24px + fade, once, on the base
  // curve. Elements are only hidden once JS runs, so no-JS stays visible.
  useAnimeScope(root, () => {
    animate('.lp-nav', { opacity: [0, 1], translateY: [-14, 0], duration: 560, ease: 'out(3)' })
    animate('.lp-hero-copy', { opacity: [0, 1], translateY: [26, 0], duration: 720, ease: 'out(4)' })
    animate('.lp-hero-visual', { opacity: [0, 1], translateY: [34, 0], duration: 800, delay: 150, ease: 'out(4)' })
  }, [])
  useEffect(() => {
    const rootEl = root.current
    if (!rootEl) return undefined
    const targets = rootEl.querySelectorAll('.lp-reveal, .landing-feature-card, .lp-stat, [data-io]')
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return undefined
    targets.forEach((el) => el.classList.add('lp-io'))
    const io = new IntersectionObserver((entries) => {
      entries.forEach((entry) => {
        if (entry.isIntersecting) {
          entry.target.classList.add('lp-in')
          io.unobserve(entry.target)
        }
      })
    }, { threshold: 0.12 })
    targets.forEach((el, i) => {
      el.style.transitionDelay = `${(i % 3) * 70}ms`
      io.observe(el)
    })
    return () => {
      io.disconnect()
      targets.forEach((el) => { el.classList.remove('lp-io', 'lp-in'); el.style.transitionDelay = '' })
    }
  }, [])
  const scrollTo = (id) => document.getElementById(id)?.scrollIntoView({ behavior: 'smooth', block: 'start' })

  return (
    <main ref={root} id="lp-main" className="lp-dark min-h-screen text-[#eef2fb]" dir="rtl">
      {/* B10: skip to content for keyboard users */}
      <a href="#lp-main" className="lp-skip">تخطَّ إلى المحتوى</a>
      {/* ── NAV (B7) — compact floating bar off the top edge, sized to its
          content, translucent over a blur. 4 links only, التفاصيل في الفوتر ── */}
      <header className="lp-nav pointer-events-none fixed inset-x-0 top-4 z-40 flex justify-center px-4">
        <nav className="pointer-events-auto flex w-fit max-w-full items-center gap-3 rounded-2xl border border-white/10 bg-[#0B1F3A]/80 py-2 pe-2 ps-4 shadow-xl shadow-black/25 backdrop-blur-xl" aria-label="التنقل الرئيسي">
          <a href="/" className="flex items-center gap-3 text-[#eef2fb]" aria-label="النخبة — الرئيسية">
            <img src="/nokhba-mark.svg" alt="شعار النخبة" className="h-9 w-9 rounded-xl shadow-lg shadow-black/30" />
            <span className="hidden font-bold min-[420px]:inline">النخبة</span>
          </a>
          <div className="hidden items-center gap-6 text-sm font-bold text-slate-300 lg:flex">
            <a className="transition hover:text-white" href="/features">المميزات</a>
            <a className="transition hover:text-white" href="/pricing">الأسعار</a>
            <a className="transition hover:text-white" href="/solutions">الحلول</a>
            <button className="transition hover:text-white" onClick={() => scrollTo('faq')}>الأسئلة الشائعة</button>
          </div>
          <div className="flex items-center gap-2">
            <button onClick={onLogin} className="min-h-11 rounded-xl px-3 text-sm font-bold text-slate-200 transition hover:bg-white/10">تسجيل الدخول</button>
            <a href={signup()} onClick={() => track('trial_cta_click', { source: 'nav' })} className="inline-flex min-h-11 min-w-[120px] items-center justify-center rounded-xl bg-[#C9A24B] px-3 text-sm font-bold text-[#1D1503] shadow-lg shadow-nk-500/20 transition hover:-translate-y-0.5 hover:bg-[#977529] active:scale-[0.98]">ابدأ التجربة المجانية</a>
          </div>
        </nav>
      </header>

      {/* ── SECTION 1 — HERO ── */}
      <section id="top" className="relative overflow-hidden">
        <div className="lp-hero-bg" aria-hidden="true" />
        <div className="relative mx-auto grid max-w-7xl items-center gap-12 px-5 pb-16 pt-28 sm:px-8 lg:grid-cols-[1.02fr_.98fr] lg:gap-16 lg:pb-24 lg:pt-32">
          <div className="lp-hero-copy">
            <span className="lp-eyebrow">منصة عربية للمدرّس وطلابه</span>
            {/* B5: heading gradient white→#9B9B9B, max-w 680px (max-w-2xl), meaningful line breaks */}
            <h1 className="lp-hero-title mt-6 max-w-2xl text-4xl font-bold leading-10 sm:text-6xl sm:leading-none">
              نظّم شغلك
              <br />
              مع طلابك
              <br />
              <span className="lp-gold-text">من مكان واحد.</span>
            </h1>
            <p className="mt-6 max-w-xl text-lg leading-7 text-slate-300">
              الحضور والواجبات والامتحانات وتقارير أولياء الأمور على واتساب —
              في نظام واحد بسيط بيشغل يومك كله من موبايلك في دقايق.
            </p>
            <div className="mt-8 flex flex-wrap items-center gap-4">
              <a href={signup()} onClick={() => track('trial_cta_click', { source: 'hero' })} className="inline-flex min-h-14 min-w-[190px] items-center justify-center rounded-2xl bg-[#C9A24B] hover:bg-[#977529] px-6 text-sm font-bold text-[#1D1503] shadow-xl shadow-nk-500/25 transition hover:-translate-y-0.5 active:scale-[0.98]">ابدأ التجربة المجانية</a>
              <a href={WHATSAPP_URL} target="_blank" rel="noreferrer" onClick={() => track('whatsapp_click', { source: 'hero' })} className="inline-flex min-h-14 items-center justify-center gap-2 rounded-2xl border border-[#25D366]/30 bg-[#25D366]/10 px-6 text-sm font-bold text-[#4be08a] transition hover:bg-[#25D366]/20">
                <span aria-hidden="true">◉</span> تواصل معنا عبر واتساب
              </a>
            </div>
            <div className="mt-8 flex flex-wrap gap-x-6 gap-y-2 text-xs font-bold text-slate-400">
              <span>✓ تجربة 7 أيام من غير بطاقة</span>
              <span>✓ بياناتك محمية على مستوى قاعدة البيانات</span>
              <span>✓ شغال من موبايلك</span>
            </div>
          </div>

          {/* REAL product interface — captured from the running app */}
          <div className="lp-hero-visual relative">
            <div className="relative rounded-3xl border border-white/12 bg-white/[0.06] p-3 shadow-2xl shadow-black/40 backdrop-blur-xl sm:p-4">
              <div className="mb-3 flex items-center justify-between px-1">
                <div className="text-sm font-bold text-slate-400">مسار الحصة — واجهة حقيقية من المنصة</div>
                <span className="rounded-xl border border-emerald-300/25 bg-emerald-400/15 px-3 py-1 text-xs font-bold text-emerald-300">لقطة حية</span>
              </div>
              <Shot s={SCREENS.session} alt="مساحة الحصة الحقيقية في منصة النخبة: تبويبات الحضور والتفاعل والواجب والامتحانات والتقرير" priority className="w-full rounded-xl" />
              <div className="lp-float absolute -bottom-5 right-6 rounded-2xl border border-emerald-300/30 bg-[#0B1F3A]/95 px-4 py-3 shadow-xl shadow-black/40 backdrop-blur">
                <div className="flex items-center gap-2 text-xs font-bold"><span className="lp-pulse-dot h-2.5 w-2.5 rounded-full bg-[#25D366]" /> واتساب · قائمة الإرسال</div>
                <div className="mt-1 text-sm text-slate-300">بتكمّل من حيث توقفت — حتى لو الصفحة اتقفلت ✓</div>
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* ── SECTION 2 — OWNER-SET SPEED STATS ── */}
      <section className="border-y border-white/10 bg-[#0B1F3A]/60 px-5 py-12 sm:px-8" aria-label="مؤشرات السرعة">
        <div className="mx-auto grid max-w-7xl gap-8 sm:grid-cols-2 lg:grid-cols-4">
          {STATS.map((s) => (
            <div key={s.label} className="lp-stat border-white/10 text-center sm:border-l sm:pl-6 sm:text-right sm:last:border-l-0 sm:last:pl-0">
              <div className="text-4xl font-bold text-[#D3B36B]"><Counter value={s.value} suffix={s.suffix} /></div>
              <div className="mt-2 text-sm font-bold text-slate-200">{s.label}</div>
              <div className="mt-1 text-xs text-slate-400">{s.note}</div>
            </div>
          ))}
        </div>
        <p className="mx-auto mt-8 max-w-2xl text-center text-sm leading-5 text-slate-500">أرقام تقديرية من فريق النخبة لتوضيح حجم التوفير المتوقع — مش نتايج عملاء موثّقة. المؤشر الوحيد اللي تقدر تتحقق منه بنفسك: الحضور الكامل لمجموعة في حوالي 60 ثانية.</p>
      </section>

      {/* ── TAGLINE REVEAL (B11) ── */}
      <TaglineReveal />

      {/* ── WHAT'S NEW — تحديث نوفمبر 2026: ميزات نزلت فعلًا على الإنتاج ── */}
      <section id="whats-new" aria-label="الجديد في النخبة" className="scroll-mt-28 border-y border-white/10 bg-[#0B1F3A]/60 px-5 py-16 sm:px-8 sm:py-20">
        <div className="mx-auto max-w-7xl">
          <SectionHead
            center
            eyebrow="تحديث 26 نوفمبر 2026"
            title="إيه الجديد في النخبة؟"
            sub="تحديث الشهر ده بيخليك تسيطر على جدول مجموعاتك وأسرع في شغل اليوم — وكل الميزات دي متاحة دلوقتي في حسابك من غير أي إعداد."
          />
          <div className="mt-12 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {UPDATES.map(([icon, t, d]) => (
              <article key={t} data-io className="lp-glow-card rounded-3xl border border-white/10 bg-white/[0.05] p-6">
                <div className="flex h-11 w-11 items-center justify-center rounded-2xl bg-nk-400/15 text-nk-300 ring-1 ring-nk-300/30">{hasIcon(icon) ? <Icon name={icon} size={22} /> : icon}</div>
                <h3 className="mt-4 text-lg font-bold">{t}</h3>
                <p className="mt-2 text-base leading-6 text-slate-300/90">{d}</p>
              </article>
            ))}
          </div>
          <p className="mt-6 text-center text-sm font-bold text-slate-400">
            خطوات شرح كل ميزة دي ضفناها في الجولة التعريفية جوه المنصة — من زر المساعدة.
          </p>
          <div className="mt-8 text-center">
            <button onClick={onLogin} className="inline-flex min-h-12 items-center rounded-2xl border border-white/15 bg-white/5 px-6 text-sm font-bold text-slate-100 transition hover:bg-white/10 active:scale-[0.98]">افتح المنصة وجرّب التحديث</button>
          </div>
        </div>
      </section>

      {/* ── SECTION 3 — PRODUCT SHOWCASE (real screenshots, compact grid) ── */}
      <section id="showcase" className="mx-auto max-w-7xl scroll-mt-24 px-5 py-16 sm:px-8 sm:py-20">
        <SectionHead
          eyebrow="شوف المنصة نفسها"
          title="واجهات حقيقية — مش تصميمات دعائية."
          sub="دي شاشات المنصة الفعلية بأسماء وبيانات تجريبية: من لوحة اليوم لحد تقرير فريق التحليل."
        />
        <div className="mt-12 grid gap-8 md:grid-cols-2">
          {[
            [SCREENS.dashboard, 'لوحة اليوم', 'حصصك ومجموعاتك وما يحتاج انتباهك — من أول شاشة كل ما تفتح.', 'لوحة اليوم في منصة النخبة تعرض حصص اليوم ونظرة عامة'],
            [SCREENS.students, 'إدارة الطلاب', 'ملف كامل لكل طالب، بحث فوري، وإضافة دفعة كاملة دفعة واحدة.', 'قائمة الطلاب في منصة النخبة مع البحث وأزرار QR'],
            [SCREENS.reports, 'التقارير', 'بتتبنى تلقائيًا من حضور الطالب وواجبه ونتايجه — تراجعها وتبعتها.', 'شاشة التقارير في منصة النخبة مع قوالب الرسائل'],
            [SCREENS.insights, 'فريق التحليل', 'ملخص أسبوعي بيقولك الوضع عامل إزاي — ويسيبك للنقاط المهمة بس.', 'تقرير فريق التحليل الأسبوعي في منصة النخبة'],
          ].map(([s, t, d, alt]) => (
            <figure key={t} className="lp-reveal">
              <Shot s={s} alt={alt} className="w-full" />
              <figcaption className="mt-4">
                <h3 className="text-lg font-bold">{t}</h3>
                <p className="mt-1 text-sm leading-7 text-slate-300/90">{d}</p>
              </figcaption>
            </figure>
          ))}
        </div>
        <div className="mt-10 text-center">
          <a href="/features" className="inline-flex min-h-12 items-center rounded-2xl border border-white/15 bg-white/5 px-6 text-sm font-bold text-slate-100 transition hover:bg-white/10">استعرض كل المميزات بالتفصيل</a>
        </div>
      </section>

      {/* ── SECTION 4 — THE PROBLEM ── */}
      <section className="scroll-mt-24 border-y border-white/10 bg-[#0B1F3A]/60 px-5 py-16 sm:px-8 sm:py-20">
        <div className="mx-auto max-w-7xl">
          <SectionHead
            center
            eyebrow="المشكلة اللي كل مدرّس بيعرفها"
            title="كل يوم قائمة طلابك بتكبر… والبيانات بتتوزع أكتر."
            sub="الطلاب في مكان، والحضور في مكان تاني، والتقارير بتتجمع إيدويًا — ومحدش شايل الصورة الكاملة."
          />
          <div className="mt-12 grid gap-4 md:grid-cols-3">
            {PROBLEMS.map(([icon, t, d]) => (
              <div key={t} className="lp-reveal rounded-3xl border border-white/10 bg-white/[0.04] p-6">
                <div className="flex h-11 w-11 items-center justify-center rounded-2xl bg-rose-400/10 text-lg text-rose-300 ring-1 ring-rose-300/25">{icon}</div>
                <h3 className="mt-4 font-bold">{t}</h3>
                <p className="mt-2 text-sm leading-7 text-slate-300/90">{d}</p>
              </div>
            ))}
          </div>
          <p className="mx-auto mt-10 max-w-2xl text-center text-sm leading-8 text-slate-300">
            النتيجة: وقت المدرس بيتاكل في تنسيق بدل تدريس، وولي الأمر مش متابع.
          </p>
        </div>
      </section>

      {/* ── SECTION 5 — THE ALNOKHBA WAY: ONE CONNECTED WORKFLOW ── */}
      <section className="mx-auto max-w-7xl px-5 py-16 sm:px-8 sm:py-20">
        <SectionHead
          center
          eyebrow="طريقة النخبة"
          title="مش مجموعة ميزات — مسار شغل واحد متصل."
          sub="من أول لمسة حضور لحد ما التقرير يوصل لولي الأمر — كل خطوة بتغذي اللي بعدها، والحفظ التلقائي معاك في كل خطوة."
        />
        <ol className="mt-12 grid gap-3 sm:grid-cols-2 lg:grid-cols-4" aria-label="مسار الشغل المتصل">
          {WORKFLOW.map(([t, d], i) => (
            <li key={t} className="lp-reveal relative rounded-2xl border border-white/10 bg-white/[0.05] p-4">
              <div className="flex items-center gap-3">
                <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-[#C9A24B] text-sm font-bold text-[#1D1503]">{i + 1}</span>
                <h3 className="font-bold">{t}</h3>
              </div>
              <p className="mt-2 text-xs leading-6 text-slate-400">{d}</p>
            </li>
          ))}
        </ol>
        <p className="mt-6 text-center text-xs font-bold text-slate-400">
          ملاحظة مهمة: الحفظ مش الإنهاء — الحصة تفضل مفتوحة وقابلة للاستكمال، والإنهاء بتحسمه أنت لما تخلص.
        </p>
      </section>

      {/* ── SECTION 6 — CORE FEATURES (icons → /features) ── */}
      <section id="features" className="scroll-mt-24 border-y border-white/10 bg-[#0B1F3A]/60 px-5 py-16 sm:px-8 sm:py-20">
        <div className="mx-auto max-w-7xl">
          <SectionHead
            eyebrow="قدرات المنصة"
            title="أدوات أساسية — مظبوطة لشغل المدرس الحقيقي."
            sub="جمعنا المهام اللي بتتكرر كل يوم في تجربة واحدة سريعة، ونقلنا التفاصيل الثانوية بعيد عن طريقك."
          />
          <div className="mt-12 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {FEATURES.map(([icon, t, d]) => (
              <article key={t} className="landing-feature-card lp-glow-card rounded-3xl border border-white/10 bg-white/[0.05] p-6">
                <div className="flex h-11 w-11 items-center justify-center rounded-2xl bg-nk-400/15 text-nk-300 ring-1 ring-nk-300/30">{hasIcon(icon) ? <Icon name={icon} size={22} /> : icon}</div>
                <h3 className="mt-4 text-lg font-bold text-[#D3B36B]">{t}</h3>
                <p className="mt-2 text-sm leading-7 text-slate-300/90">{d}</p>
              </article>
            ))}
          </div>
          <div className="mt-10 text-center">
            <a href="/features" className="inline-flex min-h-12 items-center rounded-2xl border border-white/15 bg-white/5 px-6 text-sm font-bold text-slate-100 transition hover:bg-white/10">استعرض كل المميزات بالتفصيل</a>
          </div>
        </div>
      </section>

      {/* ── SECTION 7 — OWNER / MANAGEMENT VIEW ── */}
      <section className="scroll-mt-24 border-y border-white/10 bg-[#0B1F3A]/60 px-5 py-16 sm:px-8 sm:py-20">
        <div className="mx-auto grid max-w-7xl items-center gap-12 lg:grid-cols-[1.05fr_.95fr]">
          <div className="order-2 lg:order-1">
            <Shot s={SCREENS.dashboard} alt="لوحة اليوم في منصة النخبة — نظرة المدير على حصص اليوم والطلاب" className="w-full" />
          </div>
          <div className="order-1 lg:order-2">
            <SectionHead
              eyebrow="للمدرّس وللفريق"
              title="اعرف اللي بيحصل من غير ما تلاحق الفريق."
              sub="البيانات بتتحدث لحظيًا مع شغل المدرسين — وإنت بتشوف الصورة الكاملة من مكانك."
            />
            <ul className="mt-6 space-y-3">
              {OWNER_POINTS.map(([t, d]) => (
                <li key={t} className="flex gap-3">
                  <span className="mt-1 flex h-6 w-6 shrink-0 items-center justify-center rounded-lg bg-nk-400/15 text-xs font-bold text-nk-300 ring-1 ring-nk-300/30">✓</span>
                  <div><b className="font-bold">{t}</b><p className="mt-0.5 text-sm leading-6 text-slate-300/90">{d}</p></div>
                </li>
              ))}
            </ul>
          </div>
        </div>
      </section>

      {/* ── SECTION 8 — SMART INSIGHTS (rules + validation, NOT "AI") ── */}
      <section id="insights" className="mx-auto max-w-7xl scroll-mt-24 px-5 py-16 sm:px-8 sm:py-20">
        <div className="grid items-center gap-12 lg:grid-cols-[1.05fr_.95fr]">
          <div className="order-2 lg:order-1">
            <div className="lp-reveal relative rounded-3xl border border-nk-300/20 bg-white/[0.04] p-4 sm:p-6">
              <div className="flex items-center justify-between border-b border-white/10 pb-4">
                <div className="flex items-center gap-2 font-bold text-nk-200"><Icon name="sparkles" size={18} /> فريق التحليل</div>
                <span className="rounded-full border border-white/10 bg-white/5 px-3 py-1 text-sm font-bold text-slate-300">تحليل الأسبوع · اكتمل ✓</span>
              </div>
              <div className="mt-4 space-y-3">
                <div className="rounded-lg border border-white/10 bg-[#0B1F3A]/70 p-4">
                  <div className="text-sm font-bold">غياب مجموعة الأحد عالي وزايد</div>
                  <p className="mt-2 text-xs leading-6 text-slate-300/90">الغياب وصل 34% في آخر 4 أسابيع مقابل 18% الشهر اللي فاته — وبيأثر على 77 طالب.</p>
                  <div className="mt-3 flex flex-wrap gap-1.5">
                    <span className="rounded-full bg-white/5 px-3 py-1 text-xs font-bold text-slate-300">نسبة الغياب فوق الحد المقلق</span>
                    <span className="rounded-full bg-white/5 px-3 py-1 text-xs font-bold text-slate-300">77 طالب متأثر</span>
                  </div>
                </div>
                <div className="rounded-lg border border-white/10 bg-[#0B1F3A]/70 p-4">
                  <div className="text-sm font-bold">تسليم الواجب نازل بشكل ملحوظ</div>
                  <p className="mt-2 text-xs leading-6 text-slate-300/90">النسبة نزلت لـ 35% بعد ما كانت 82% — أول خطوة: تذكير لأولياء الأمور.</p>
                </div>
              </div>
              <p className="mt-4 text-center text-sm font-bold text-slate-400">مرة كل أسبوع — في مكان خاص جوه حسابك، من غير إشعارات مزعجة</p>
            </div>
          </div>
          <div className="order-1 lg:order-2">
            <SectionHead
              eyebrow="فريق التحليل — عينك على الصورة الكبيرة"
              title="بيوصلك اللي يستاهل انتباهك — بس."
              sub="مش كل رقم يستاهل تدخلك. كل نمط بيمر بسلسلة تحقق قبل ما يوصلك: القياس، السبب، الأثر على الطلاب."
            />
            <ul className="mt-6 space-y-3">
              {[
                ['مش كل رقم…', 'انخفاض بسيط في أسبوع واحد مش رؤية. اللي بيلمس جزء كبير من المجموعة — ده اللي بيوصللك.'],
                ['بالأرقام والسبب', 'كل رؤية معاها نسبة التغير وعدد الطلاب المتأثرين والفترة — تقرر بسرعة وبثقة.'],
                ['بيتحسّن لوحده', 'لما الموقف يتحسن، الرؤية بتتقفل لوحدها — من غير تكرار مزعج.'],
              ].map(([t, d]) => (
                <li key={t} className="flex gap-3">
                  <span className="mt-1 flex h-6 w-6 shrink-0 items-center justify-center rounded-lg bg-nk-400/15 text-xs font-bold text-nk-300 ring-1 ring-nk-300/30">✓</span>
                  <div><b className="font-bold">{t}</b><p className="mt-0.5 text-sm leading-6 text-slate-300/90">{d}</p></div>
                </li>
              ))}
            </ul>
          </div>
        </div>
      </section>

      {/* ── SECTION 9 — WHATSAPP ── */}
      <section id="whatsapp" className="scroll-mt-24 border-y border-white/10 bg-[#0B1F3A]/60 px-5 py-16 sm:px-8 sm:py-20">
        <div className="mx-auto max-w-7xl">
          <SectionHead
            center
            eyebrow="تواصل يفهمه ولي الأمر"
            title="تقارير واتساب — توليد، مراجعة، وإرسال منظم."
            sub="من غير نسخ ولصق ومن غير مجموعات عشوائية: كل طالب برسالته اللي تناسبه، وإنت متحكم في كل خطوة."
          />
          <div className="mt-12 grid gap-4 md:grid-cols-3">
            {[
              ['arrow-up-right', 'توليد تلقائي', 'الرسالة بتتبني من حضور الطالب وواجبه ونتيجته — بمستوى لغة يفهمه ولي الأمر من أول قراءة.'],
              ['pencil', 'مراجعة وتعديل', 'بتشوف المستلمين قبل الإرسال، وتقدر تستبعد أو تعدّل — مفيش حاجة بتبعت من غير موافقتك.'],
              ['check', 'إرسال مضمون', 'القائمة بتمشي رسالة رسالة، بتحفظ تقدمك لو حصل أي مقاطعة، وبتنبهك لو الرسالة اتبعتت قبل كده.'],
            ].map(([icon, t, d]) => (
              <div key={t} className="lp-reveal lp-glow-card rounded-3xl border border-white/10 bg-white/[0.05] p-6">
                <div className="flex h-12 w-12 items-center justify-center rounded-2xl bg-[#25D366]/15 text-[#4be08a] ring-1 ring-[#25D366]/30">{hasIcon(icon) ? <Icon name={icon} size={24} /> : icon}</div>
                <h3 className="mt-4 text-lg font-bold">{t}</h3>
                <p className="mt-3 text-sm leading-7 text-slate-300/90">{d}</p>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* ── SECTION 10 — MOBILE (compact) ── */}
      <section className="mx-auto max-w-7xl px-5 py-16 sm:px-8 sm:py-20">
        <div className="grid items-center gap-12 lg:grid-cols-[.9fr_1.1fr]">
          <div>
            <SectionHead
              eyebrow="مصمم للموبايل الأول"
              title="شغلك مش بيقف لما تسيب المكتب."
              sub="وسط الحصة، في المواصلات، ولا في قعدة مع ولي أمر — الشغل كله من موبايلك."
            />
            <ul className="mt-6 grid gap-3 sm:grid-cols-2">
              {['حضور بلمسة واحدة', 'بحث فوري بين الطلاب', 'قائمة الإرسال من الجيب', 'إضافة للشاشة الرئيسية (PWA)'].map((t) => (
                <li key={t} className="flex items-center gap-2 text-sm font-bold text-slate-200">
                  <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-lg bg-nk-400/15 text-xs font-bold text-nk-300 ring-1 ring-nk-300/30">✓</span> {t}
                </li>
              ))}
            </ul>
          </div>
          <div className="relative mx-auto w-full max-w-[320px]">
            <div className="rounded-4xl border border-white/12 bg-white/[0.06] p-3 shadow-2xl shadow-black/40 backdrop-blur-xl">
              <Shot s={SCREENS.mobile} alt="تسجيل الحضور من الموبايل في منصة النخبة" className="w-full rounded-2xl" priority={false} />
            </div>
          </div>
        </div>
      </section>

      {/* ── SECTION 11 — HOW IT WORKS ── */}
      <section className="scroll-mt-24 border-y border-white/10 bg-[#0B1F3A]/60 px-5 py-16 sm:px-8 sm:py-20">
        <div className="mx-auto max-w-7xl">
          <SectionHead center eyebrow="إزاي تبدأ؟" title="3 خطوات — وشغلك منظم." />
          <div className="mt-12 grid gap-4 md:grid-cols-3">
            {HOW.map(([n, t, d]) => (
              <div key={n} className="relative rounded-3xl border border-white/10 bg-white/[0.05] p-6">
                <div className="flex h-12 w-12 items-center justify-center rounded-2xl bg-[#C9A24B] text-lg font-bold text-[#1D1503] shadow-lg shadow-nk-500/20">{n}</div>
                <h3 className="mt-4 text-lg font-bold">{t}</h3>
                <p className="mt-3 text-sm leading-7 text-slate-300/90">{d}</p>
              </div>
            ))}
          </div>
          <div className="mt-10 text-center"><a href="/trial" className="text-sm font-bold text-[#D3B36B] underline decoration-nk-400/40 underline-offset-4">تفاصيل التجربة المجانية</a></div>
        </div>
      </section>

      {/* ── SECTION 12 — PRICING TEASER (config-driven) ── */}
      <section id="plans" className="scroll-mt-24 border-y border-white/10 bg-[#0B1F3A]/60 px-5 py-16 sm:px-8 sm:py-20">
        <div className="mx-auto max-w-7xl">
          <SectionHead center eyebrow="الباقات" title="3 باقات واضحة — ابدأ مجانًا وشوف الفايدة بنفسك." sub={`تجربة مجانية ${fmtAr(TRIAL.days)} أيام بكل المميزات ومن غير بطاقة. بعدها باقات بتبدأ من 200 جنيه — والتفعيل بيتم على واتساب.`} />
          <div className="mx-auto mt-12 grid gap-4 lg:max-w-5xl lg:grid-cols-3">
            {PLANS.map((p) => (
              <div key={p.id} className={`lp-reveal relative flex flex-col rounded-3xl border p-6 ${p.highlighted ? 'border-nk-300/45 bg-white/[0.06] shadow-2xl shadow-nk-500/10' : 'border-white/10 bg-white/[0.05]'}`}>

                <div className="text-sm font-bold text-slate-400">{p.who}</div>
                <h3 className="mt-1 text-2xl font-bold">{p.name}</h3>
                <div className="mt-3 flex items-baseline gap-2">
                  <span className="text-3xl font-bold text-[#D3B36B]">{formatPrice(p)}</span>
                </div>
                <div className="mt-2 text-sm font-bold text-slate-300">{p.studentLimit}</div>
                <ul className="mt-4 flex-1 space-y-2">
                  {p.capabilities.slice(0, 3).map((c) => (
                    <li key={c} className="flex items-start gap-2 text-sm leading-6 text-slate-200">
                      <span className="mt-1 h-1.5 w-1.5 shrink-0 rounded-full bg-[#C9A24B]" /> {c}
                    </li>
                  ))}
                </ul>
                {p.notIncluded && (
                  <p className="mt-3 text-xs leading-5 text-slate-400">مش فيها: {p.notIncluded.join(' · ')}</p>
                )}
                <a href="/pricing" onClick={() => track('pricing_view', { source: 'landing-plan', plan: p.id })} className={`mt-6 min-h-12 w-full rounded-2xl px-5 py-3 text-center text-sm font-bold transition hover:-translate-y-0.5 ${p.highlighted ? 'bg-[#C9A24B] hover:bg-[#977529] text-[#1D1503] shadow-xl shadow-nk-500/25' : 'border border-white/15 bg-white/5 text-slate-100 hover:bg-white/10'}`}>
                  تفاصيل الباقة
                </a>
              </div>
            ))}
          </div>
          <p className="mt-6 text-center text-xs text-slate-400">مفيش دفع أونلاين ولا تجديد تلقائي — التفعيل بيتأكد معك شخصيًا على واتساب.</p>
        </div>
      </section>

      {/* ── SECTION 13 — FAQ ── */}
      <section id="faq" className="mx-auto max-w-3xl scroll-mt-24 px-5 py-16 sm:px-8 sm:py-20">
        <SectionHead center eyebrow="أسئلة شائعة" title="كل ما تحتاج معرفته قبل البدء." />
        <div className="mt-10" onClick={() => {}}>
          <FaqList faqs={FAQS} source="landing" />
        </div>
      </section>

      {/* ── SECTION 14 — FINAL CTA ── */}
      <section className="px-5 pb-20 sm:px-8">
        <div className="lp-cta-band lp-reveal mx-auto max-w-7xl rounded-3xl border border-white/10 px-6 py-16 text-center sm:px-10">
          <h2 className="text-3xl font-bold sm:text-4xl">جاهز تنظّم شغلك من مكان واحد؟</h2>
          <p className="mx-auto mt-4 max-w-xl text-sm leading-8 text-slate-300">
            تجربة مجانية 7 أيام بكامل المميزات — من غير بطاقة دفع. ولو حابب تسأل الأول، إحنا على واتساب.
          </p>
          <div className="mt-8 flex flex-wrap items-center justify-center gap-4">
            <a href={signup()} onClick={() => track('trial_cta_click', { source: 'final' })} className="inline-flex min-h-14 min-w-[190px] items-center justify-center rounded-2xl bg-[#C9A24B] hover:bg-[#977529] px-6 text-sm font-bold text-[#1D1503] shadow-xl shadow-nk-500/25 transition hover:-translate-y-0.5 active:scale-[0.98]">ابدأ تجربتك المجانية</a>
            <a href={WHATSAPP_URL} target="_blank" rel="noreferrer" onClick={() => track('whatsapp_click', { source: 'final' })} className="inline-flex min-h-14 items-center justify-center gap-2 rounded-2xl border border-[#25D366]/30 bg-[#25D366]/10 px-6 text-sm font-bold text-[#4be08a] transition hover:bg-[#25D366]/20">
              <span aria-hidden="true">◉</span> تواصل معنا عبر واتساب
            </a>
          </div>
        </div>
      </section>

      {/* ── SECTION 15 — FOOTER ── */}
      <footer className="border-t border-white/10 bg-[#09142E] px-5 py-12 sm:px-8">
        <div className="mx-auto grid max-w-7xl gap-10 sm:grid-cols-2 lg:grid-cols-4">
          <div>
            <div className="flex items-center gap-3">
              <img src="/nokhba-mark.svg" alt="شعار النخبة" className="h-9 w-9 rounded-xl" />
              <span className="font-bold">النخبة</span>
            </div>
            <p className="mt-4 text-sm leading-7 text-slate-400">منصة عربية للمدرّس وطلابه: الطلاب والحصص والحضور والامتحانات والتقارير والتحليل — من مكان واحد.</p>
          </div>
          {[
            ['المنتج', [['المميزات', '/features'], ['الأسعار', '/pricing'], ['الحلول', '/solutions'], ['المصادر', '/resources']]],
            ['الشركة', [['من نحن', '/about'], ['تواصل معنا', '/contact'], ['التجربة المجانية', '/trial']]],
            ['قانوني', [['سياسة الخصوصية', '/privacy'], ['تسجيل الدخول', '/?auth=login'], ['إنشاء حساب', '/?auth=signup']]],
          ].map(([title, links]) => (
            <nav key={title} aria-label={title}>
              <h3 className="text-sm font-bold text-slate-200">{title}</h3>
              <ul className="mt-4 space-y-2 text-sm text-slate-400">
                {links.map(([label, href]) => (
                  <li key={href + label}>
                    {href.startsWith('/?') ? (
                      <button className="transition hover:text-white" onClick={href === '/?auth=login' ? onLogin : onSignup}>{label}</button>
                    ) : (
                      <a className="transition hover:text-white" href={href}>{label}</a>
                    )}
                  </li>
                ))}
              </ul>
            </nav>
          ))}
        </div>
        <div className="mx-auto mt-10 max-w-7xl border-t border-white/10 pt-6 text-center text-xs text-slate-500">
          © {new Date().getFullYear()} النخبة — كل الحقوق محفوظة.
        </div>
      </footer>

      <a
        href={WHATSAPP_URL}
        target="_blank"
        rel="noreferrer"
        onClick={() => track('whatsapp_click', { source: 'floating' })}
        aria-label="التواصل عبر WhatsApp على رقم 01288311778"
        className="fixed bottom-5 left-5 z-50 inline-flex min-h-12 items-center gap-2 rounded-2xl bg-[#25D366] px-4 text-sm font-bold text-[#06231a] shadow-xl shadow-emerald-900/30 transition hover:-translate-y-0.5 hover:bg-[#20bd5a]"
      >
        <span aria-hidden="true" className="text-lg leading-none">◉</span>
        <span className="hidden sm:inline">واتساب</span>
      </a>
    </main>
  )
}

