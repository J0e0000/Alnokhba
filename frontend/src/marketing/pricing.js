// ═══════════════════════════════════════════════════════════════════════════
// PRICING — THE single source of truth (3-tier model, owner-approved 2026-12).
// Every pricing surface (landing plans, /pricing page, landing-new, trial
// page) reads from this file. NO price numbers are hard-coded anywhere else.
//
// Approved tiers (owner, 2026-12 — exact words):
//   الأساسي  200 جنيه/شهر — حتى 150 طالب — أساسيات الشغل اليومي (حضور وغياب،
//            تقارير) — من غير امتحانات أونلاين ولا تسليم واجبات.
//   الأوسط   300 جنيه/شهر — من 150 لحد 400 طالب — شامل كل الامتحانات
//            (امتحانات الحصص والأونلاين وكل الحاجات دي).
//   الأخير   450 جنيه/شهر — لأي حد عدّى 400 طالب — بكل الامتيازات الفعلية
//            (واجبات + ذكاء اصطناعي، فريق التحليل، حسابات مساعدين، PWA،
//            تخصيص الهوية).
//
// Honest model rules (verified in code, do not violate):
//  - No self-serve payment gateway exists → activation/renewal happens on
//    WhatsApp after confirmation (SubscriptionGate). No auto-billing.
//  - Trial = time-limited 7 days, full core product, no card. After the
//    trial the account is PAUSED (not deleted) and data is retained for
//    DATA PRESERVATION GUARANTEE (owner, 2026-09): expiry PAUSES access only.
//  - Backend note: profiles.subscription_expires_at defaults to now()+7d
//    only after migration_046 is applied; until then the admin grants the
//    7-day window manually at activation (تفعيل/تمديد في لوحة الأدمن).
//  - The per-tier student ranges are the OWNER'S published scope — shown on
//    every pricing surface exactly as written here.
// ═══════════════════════════════════════════════════════════════════════════

export const TRIAL = {
  days: 7, // approved trial length (owner, 2026-09)
  noCard: true, // verified: signup asks name + phone + email + password only
  autoBilling: false, // verified: no payment gateway connected
  assistance: true, // verified: WhatsApp support from the real number
  pausedNotDeleted: true, // product decision: expired account is paused, data kept
  // DATA PRESERVATION GUARANTEE: no retention window, no auto-deletion, ever.
  // Expiry pauses access only; renewal restores everything exactly as it was.
  afterTrial: 'الحساب بيتوقف مؤقتًا (مش حذف) — وبياناتك تفضل محفوظة ومش بتتحذف، والتجديد بيرجّع كل حاجة زي ما هي',
  dataRetention: 'بياناتك محفوظة ومش بتتحذف تلقائيًا أبدًا — انتهاء الاشتراك بيوقف الوصول مؤقتًا بس، والتجديد بيعيد كل حاجة زي ما هي',
}

export const PLANS = [
  {
    id: 'basic',
    name: 'الأساسية',
    tagline: 'أساسيات الشغل اليومي — حضور وتقارير أولياء الأمور',
    who: 'للمدرّس اللي عايز ينظّم طلابه ويوصل لأولياء أمورهم',
    monthlyPrice: 200,
    annualPrice: null, // لا توجد أسعار سنوية معتمدة — تتفق عليها على واتساب
    priceUnit: 'جنيه',
    studentLimit: 'حتى 150 طالب',
    branchLimit: null, // الفروع لسه قيد التطوير — مش محور تسعير
    highlighted: false,
    cta: { label: 'ابدأ التجربة المجانية', kind: 'trial' },
    // كل سطر هنا متحقق منه في الكود الفعلي — مفيش ميزة غير موجودة.
    capabilities: [
      'طلاب ومجموعات — ملف كامل لكل طالب وإضافة دفعة واحدة',
      'حضور وغياب بلمسة واحدة أو بمسح QR — بحفظ تلقائي',
      'تقارير واتساب لأولياء الأمور: توليد تلقائي ومراجعة قبل الإرسال',
      'بوابة الطالب وولي الأمر برابط QR — من غير كلمة سر',
      'درجات الطلاب محفوظة ومجمّعة في مكان واحد',
    ],
    notIncluded: ['امتحانات أونلاين', 'تسليم واجبات'],
  },
  {
    id: 'middle',
    name: 'المتوسطة',
    tagline: 'شامل كل الامتحانات — امتحانات الحصص والأونلاين',
    who: 'للمدرّس اللي حجم شغله أكبر وبيمتحن طلابه',
    monthlyPrice: 300,
    annualPrice: null,
    priceUnit: 'جنيه',
    studentLimit: 'من 150 لحد 400 طالب',
    branchLimit: null,
    highlighted: true, // المتوسطة هي الباقة الأشهر — الإبراز ليها
    cta: { label: 'ابدأ التجربة المجانية', kind: 'trial' },
    capabilities: [
      'كل مميزات الباقة الأساسية',
      'كل الامتحانات: امتحانات الحصص والامتحانات الأونلاين ومتابعة المحاولات',
      'الدرجات بأقسامها ودرجة قصوى لكل قسم',
      'تقارير واتساب لأولياء الأمور — توليد تلقائي ومراجعة قبل الإرسال',
      'بوابة الطالب وولي الأمر برابط QR — حضور ونتائج من غير كلمة سر',
    ],
    notIncluded: ['تسليم الواجبات وتصحيحها', 'فريق التحليل وحسابات المساعدين'],
  },
  {
    id: 'premium',
    name: 'المتقدمة',
    tagline: 'واجبات بالذكاء الاصطناعي + فريق التحليل + حسابات مساعدين + تطبيق موبايل بهويتك',
    who: 'لأي مدرّس أو أكاديمية عدد طلابه عدّى 400 طالب',
    monthlyPrice: 450,
    annualPrice: null,
    priceUnit: 'جنيه',
    studentLimit: 'أكتر من 400 طالب — بلا حد أقصى',
    branchLimit: null,
    highlighted: false,
    cta: { label: 'ابدأ التجربة المجانية', kind: 'trial' },
    capabilities: [
      'كل مميزات الباقة المتوسطة',
      'واجبات بتتوزع وبتتصحّح من مكانها + تحويل واجب بالصورة لاختبار تفاعلي بالذكاء الاصطناعي',
      'فريق التحليل: مراجعة أسبوعية لمؤشرات كل مجموعة بأسباب وخطوات مقترحة',
      'حسابات مساعدين لفريق الشغل + إشعارات لحظية',
      'تطبيق موبايل (PWA) + تخصيص الهوية: الاسم واللوجو والألوان',
    ],
    notIncluded: null,
  },
]

export const PRICING_NOTE =
  '3 باقات واضحة: الأساسية 200 جنيه حتى 150 طالب، والمتوسطة 300 جنيه لحد 400 طالب، والمتقدمة 450 جنيه لأكتر من كده — التفعيل والتجديد بيتأكد معاك شخصيًا على واتساب. مفيش دفع أونلاين ولا تجديد تلقائي ولا خصم صامت.'

/** Renders the exact monthly price in LATIN digits (owner rule: numerals are Latin). */
export function formatPrice(plan) {
  if (plan.monthlyPrice == null) return plan.priceUnit // 'سعر مخصص'
  return `${plan.monthlyPrice} ${plan.priceUnit} / شهر`
}

/** LATIN digits for any number shown inside Arabic copy (owner rule). */
export const fmtAr = (n) => String(Number(n))
