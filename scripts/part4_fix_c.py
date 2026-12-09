#!/usr/bin/env python3
"""Part 4 fixes — part C: student portal wording + landing/marketing pages."""

def patch(path, pairs):
    s = open(path, encoding='utf-8').read()
    misses = []
    for old, new in pairs:
        if old not in s:
            misses.append(old[:60])
            continue
        s = s.replace(old, new)
    open(path, 'w', encoding='utf-8').write(s)
    print(("OK  " if not misses else "PART"), path, ("| misses: " + " ; ".join(misses)) if misses else "")

# ── Portal ──────────────────────────────────────────────────────────────────
patch('src/portal/ui.jsx', [
    ("أهلاً {short}", "أهلًا {short}"),
])
patch('src/portal/format.js', [
    ("const WEEKDAYS = ['الأحد', 'الإثنين', 'الثلاثاء', 'الأربعاء', 'الخميس', 'الجمعة', 'السبت']",
     "const WEEKDAYS = ['الأحد', 'الاثنين', 'الثلاثاء', 'الأربعاء', 'الخميس', 'الجمعة', 'السبت']"),
])
patch('src/portal/sheets.jsx', [
    ("لم يُرصد بعد", "لم يُسجَّل بعد"),
])
patch('src/portal/screens/Results.jsx', [
    ("امتحانات منفصلة", "امتحانات مستقلة"),
])
# Plurals in the portal screens: «واجب واحد / واجبين / N واجبات» already handled
# in Homework.jsx summary; portal notifications «N جديد» stays (correct for جديد).

# ── LandingPage: stale date + decorative ◉ ─────────────────────────────────
patch('src/pages/LandingPage.jsx', [
    ('eyebrow="تحديث 26 نوفمبر 2026"', 'eyebrow="تحديث 9 ديسمبر 2026"'),
    ('<span aria-hidden="true">◉</span> تواصل معنا عبر واتساب', 'تواصل معنا عبر واتساب'),
    ('<span aria-hidden="true" className="text-lg leading-none">◉</span> ', ''),
    ('تحديث 26 نوفمبر 2026', 'تحديث 9 ديسمبر 2026'),
])

# ── MarketingLayout: ◉ bullets ──────────────────────────────────────────────
patch('src/marketing/MarketingLayout.jsx', [
    ('<span aria-hidden="true">◉</span> {label}', '{label}'),
    ('<span aria-hidden="true" className="text-lg leading-none">◉</span>', ''),
])

# ── CorePages: ◉ icon glyph + pricing paragraph ─────────────────────────────
patch('src/marketing/pages/CorePages.jsx', [
    ("{ icon: '◉', title: 'صاحب الأكاديمية'", "{ icon: 'layers', title: 'صاحب الأكاديمية'"),
    ("الأساسي 200 جنيه حتى 150 طالب، والأوسط 300 جنيه لحد 400 طالب، والأخير 450 جنيه لأكتر من كده",
     "الأساسية 200 جنيه حتى 150 طالب، والمتوسطة 300 جنيه لحد 400 طالب، والمتقدمة 450 جنيه لأكتر من كده"),
])

# ── FeaturesPage: weekday phrase + results word ─────────────────────────────
patch('src/marketing/pages/FeaturesPage.jsx', [
    ("'قاعدة أسبوع واحد للكل: الجمعة ← الخميس'", "'قاعدة أسبوع واحد للكل: من الجمعة إلى الخميس'"),
    ("نتايجه", "نتائجه"),
    # duplicated bullet list: the aria-hidden deco cards repeated the same
    # points text next to the real list — replaced by neutral placeholders.
    ("""              <div className="grid gap-3 sm:grid-cols-2" aria-hidden="true">
                {c.points.slice(0, 4).map((p, j) => (
                  <div key={p} className={`rounded-2xl border border-white/10 bg-[#0B1F3A]/70 p-4 text-xs font-bold leading-6 text-slate-300 ${j === 0 ? 'sm:col-span-2' : ''}`}>
                    {p}
                  </div>
                ))}
              </div>""",
     """              <div className="grid gap-3 sm:grid-cols-2" aria-hidden="true">
                {c.points.slice(0, 4).map((p, j) => (
                  <div key={j} className={`rounded-2xl border border-white/10 bg-[#0B1F3A]/70 p-4 ${j === 0 ? 'sm:col-span-2' : ''}`}>
                    <div className="h-2.5 w-2/3 rounded-full bg-white/15" />
                    <div className="mt-2 h-2.5 w-1/2 rounded-full bg-white/10" />
                  </div>
                ))}
              </div>"""),
])

# ── pricing.js: plan names + capability wording ─────────────────────────────
patch('src/marketing/pricing.js', [
    ("    name: 'الأساسي',", "    name: 'الأساسية',"),
    ("    name: 'الأوسط',", "    name: 'المتوسطة',"),
    ("    name: 'الأخير',", "    name: 'المتقدمة',"),
    ("'كل مميزات الباقة الأساسية'", "'كل مميزات الباقة الأساسية'"),
    ("'كل مميزات الباقة الوسطى'", "'كل مميزات الباقة المتوسطة'"),
    ("حضور ونتايج من غير كلمة سر", "حضور ونتائج من غير كلمة سر"),
    ("highlighted: true, // الأوسط هي الباقة الأشهر — الإبراز ليها",
     "highlighted: true, // المتوسطة هي الباقة الأشهر — الإبراز ليها"),
    ("'3 باقات واضحة: الأساسي 200 جنيه حتى 150 طالب، والأوسط 300 جنيه لحد 400 طالب، والأخير 450 جنيه لأكتر من كده — التفعيل والتجديد بيتأكد معاك شخصيًا على واتساب. مفيش دفع أونلاين ولا تجديد تلقائي ولا خصم صامت.'",
     "'3 باقات واضحة: الأساسية 200 جنيه حتى 150 طالب، والمتوسطة 300 جنيه لحد 400 طالب، والمتقدمة 450 جنيه لأكتر من كده — التفعيل والتجديد بيتأكد معاك شخصيًا على واتساب. مفيش دفع أونلاين ولا تجديد تلقائي ولا خصم صامت.'"),
])

# ── LandingNew + PricingPage: pricing paragraphs ────────────────────────────
patch('src/landing-new/LandingNew.jsx', [
    ("'3 باقات: الأساسي 200 جنيه في الشهر حتى 150 طالب، والأوسط 300 جنيه من 150 لحد 400 طالب، والأخير 450 جنيه لأكتر من 400 طالب — والتفعيل بيتأكد معاك شخصيًا على واتساب. مفيش دفع أونلاين ولا خصم تلقائي.'",
     "'3 باقات: الأساسية 200 جنيه في الشهر حتى 150 طالب، والمتوسطة 300 جنيه من 150 لحد 400 طالب، والمتقدمة 450 جنيه لأكتر من 400 طالب — والتفعيل بيتأكد معاك شخصيًا على واتساب. مفيش دفع أونلاين ولا خصم تلقائي.'"),
    ("الأساسي 200 جنيه حتى 150 طالب، والأوسط 300 جنيه لحد 400 طالب، والأخير 450 جنيه لأكتر من كده",
     "الأساسية 200 جنيه حتى 150 طالب، والمتوسطة 300 جنيه لحد 400 طالب، والمتقدمة 450 جنيه لأكتر من كده"),
])
patch('src/marketing/pages/PricingPage.jsx', [
    ("'السعر مرتبط بعدد طلابك: الأساسي 200 جنيه في الشهر حتى 150 طالب، والأوسط 300 جنيه من 150 لحد 400 طالب، والأخير 450 جنيه لأكتر من 400 — وبيتأكد معك شخصيًا على واتساب قبل أي دفع، من غير تجديد تلقائي.'",
     "'السعر مرتبط بعدد طلابك: الأساسية 200 جنيه في الشهر حتى 150 طالب، والمتوسطة 300 جنيه من 150 لحد 400 طالب، والمتقدمة 450 جنيه لأكتر من 400 — وبيتأكد معك شخصيًا على واتساب قبل أي دفع، من غير تجديد تلقائي.'"),
    ("'أيوه — حسب الباقة: الأساسية لحد 150 طالب، والوسطى من 150 لحد 400 طالب، والأخيرة لأي عدد أكتر من 400. ولو طلابك زادوا، بنقلّك للباقة الأعلى من غير ما تضيع أي بيانات.'",
     "'أيوه — حسب الباقة: الأساسية لحد 150 طالب، والمتوسطة من 150 لحد 400 طالب، والمتقدمة لأي عدد أكتر من 400. ولو طلابك زادوا، بنقلّك للباقة الأعلى من غير ما تضيع أي بيانات.'"),
    ("باقات النخبة Edu للمدرّس: الأساسي 200 جنيه حتى 150 طالب، الأوسط 300 جنيه حتى 400 طالب وشامل كل الامتحانات، والأخير 450 جنيه لأكتر من 400 طالب",
     "باقات النخبة Edu للمدرّس: الأساسية 200 جنيه حتى 150 طالب، المتوسطة 300 جنيه حتى 400 طالب وشامل كل الامتحانات، والمتقدمة 450 جنيه لأكتر من 400 طالب"),
    ("3 باقات واضحة: الأساسي 200 جنيه حتى 150 طالب، والأوسط 300 جنيه لحد 400 طالب، والأخير 450 جنيه لأكتر من كده. اختار باقتك وكلمنا على واتساب",
     "3 باقات واضحة: الأساسية 200 جنيه حتى 150 طالب، والمتوسطة 300 جنيه لحد 400 طالب، والمتقدمة 450 جنيه لأكتر من كده. اختار باقتك وكلمنا على واتساب"),
])

# ── Sweep: remaining «نتايج» in marketing UI (articles content left alone) ──
import glob
for f in glob.glob('src/marketing/pages/*.jsx') + ['src/landing-new/LandingNew.jsx', 'src/pages/LandingPage.jsx']:
    s = open(f, encoding='utf-8').read()
    if 'نتايج' in s:
        s = s.replace('نتايجه', 'نتائجه').replace('نتايج', 'نتائج')
        open(f, 'w', encoding='utf-8').write(s)
        print("نتايج→نتائج in", f)

print("part C done")
