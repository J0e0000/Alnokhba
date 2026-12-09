#!/usr/bin/env python3
"""Part 4 fixes — part D: EN mode completeness (templates, nudge, settings
day names) + stage names on the overview session cards."""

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

# ── Homework presets: EN template names ─────────────────────────────────────
patch('src/lib/hwQuiz.js', [
    ("""export const HOMEWORK_PRESETS = [
  { key: 'quick5',  label: 'مراجعة سريعة (5)',   type: 'mcq', count: 5 },
  { key: 'mcq10',   label: 'واجب 10 اختيارات',   type: 'mcq', count: 10 },
  { key: 'mcq15',   label: 'واجب 15 اختيارات',   type: 'mcq', count: 15 },
  { key: 'mcq20',   label: 'اختبار قصير (20)',   type: 'mcq', count: 20 },
  { key: 'tf10',    label: 'واجب صح وغلط (10)',  type: 'tf',  count: 10 },
]""",
     """export const HOMEWORK_PRESETS = [
  { key: 'quick5',  label: 'مراجعة سريعة (5)',   labelEn: 'Quick review (5)',  type: 'mcq', count: 5 },
  { key: 'mcq10',   label: 'واجب 10 اختيارات',   labelEn: '10-MCQ homework',   type: 'mcq', count: 10 },
  { key: 'mcq15',   label: 'واجب 15 اختيارات',   labelEn: '15-MCQ homework',   type: 'mcq', count: 15 },
  { key: 'mcq20',   label: 'اختبار قصير (20)',   labelEn: 'Short quiz (20)',   type: 'mcq', count: 20 },
  { key: 'tf10',    label: 'واجب صح وغلط (10)',  labelEn: 'True/False (10)',   type: 'tf',  count: 10 },
]"""),
])
patch('src/areas/HomeworkArea.jsx', [
    ("onClick={() => newWithPreset(p)}>\n              {p.label}", "onClick={() => newWithPreset(p)}>\n              {isArabic ? p.label : p.labelEn}"),
])

# ── FeatureNudgeBanner: fully bilingual (item 1) ────────────────────────────
s = open('src/components/FeatureNudgeBanner.jsx', encoding='utf-8').read()
s = s.replace("import { useUI } from '../shell/UIContext'",
              "import { useUI } from '../shell/UIContext'\nimport { useLanguage } from '../context/LanguageContext'")
# bilingual nudge definitions
s = s.replace("const NUDGES = [", """const NUDGES = [""")
s = s.replace("{ key: 'notify-parents',\n    text: 'جربت تبعت إشعار لأولياء الأمور؟',\n    cta: 'الإشعارات',",
              "{ key: 'notify-parents',\n    text: 'جربت تبعت إشعار لأولياء الأمور؟', textEn: 'Tried sending a notification to parents yet?',\n    cta: 'الإشعارات', ctaEn: 'Notifications',")
s = s.replace("{ key: 'mobile-attendance',\n    text: 'جربت تسجل الحضور من الموبايل؟',\n    cta: 'افتح الحصة',",
              "{ key: 'mobile-attendance',\n    text: 'جربت تسجل الحضور من الموبايل؟', textEn: 'Tried recording attendance from your phone yet?',\n    cta: 'افتح الحصة', ctaEn: 'Open the session',")
s = s.replace("{ key: 'qr-cards',\n    text: 'جربت تجهز بطاقات QR جاهزة للطباعة لطلابك؟',\n    cta: 'كروت QR',",
              "{ key: 'qr-cards',\n    text: 'جربت تجهز بطاقات QR جاهزة للطباعة لطلابك؟', textEn: 'Tried preparing printable QR attendance cards for your students?',\n    cta: 'بطاقات QR', ctaEn: 'QR cards',")
s = s.replace("{ key: 'calls-queue',\n    text: 'جربت قائمة الاتصال — رتب مكالمات اليوم في مكان واحد؟',\n    cta: 'الاتصالات',",
              "{ key: 'calls-queue',\n    text: 'جربت قائمة الاتصال — رتب مكالمات اليوم في مكان واحد؟', textEn: 'Tried the call list — organizing today\\'s calls in one place?',\n    cta: 'المكالمات', ctaEn: 'Calls',")
s = s.replace("{ key: 'portal-links',\n    text: 'جربت تبعت روابط بوابة الطالب لأولياء الأمور؟',\n    cta: 'روابط البوابة',",
              "{ key: 'portal-links',\n    text: 'جربت تبعت روابط بوابة الطالب لأولياء الأمور؟', textEn: 'Tried sending student-portal links to parents?',\n    cta: 'روابط البوابة', ctaEn: 'Portal links',")
# bilingual steps
s = s.replace("steps: [\n      ['file-text', 'افتح تبويب «التقارير» من القايمة أو الشريط الجانبي.'],\n      ['edit', 'اختار التقرير اللي عايزه واضغط زر «إرسال».'],\n      ['users', 'حدد أولياء الأمور من قايمة المستلمين (تقدر تحدد الكل).'],\n      ['message', 'اضغط «بدء الإرسال» — الرسايل هتتجمع في «الرسائل» وتبعت واحدة واحدة.'],\n    ],",
"steps: [\n      ['file-text', 'افتح تبويب «التقارير» من القايمة أو الشريط الجانبي.', 'Open the Reports tab from the menu or the sidebar.'],\n      ['edit', 'اختار التقرير اللي عايزه واضغط زر «إرسال».', 'Pick the report you want and press Send.'],\n      ['users', 'حدد أولياء الأمور من قايمة المستلمين (تقدر تحدد الكل).', 'Select the parents from the recipient list (you can select all).'],\n      ['message', 'اضغط «بدء الإرسال» — الرسايل هتتجمع في «الرسائل» وتبعت واحدة واحدة.', 'Press Start sending — messages queue up in Messages and go out one by one.'],\n    ],")
s = s.replace("steps: [\n      ['calendar', 'من «الحصص» افتح حصة النهاردة.'],\n      ['users', 'تبويب «الحضور» بيفتح على طول — لستة الطلاب قدامك.'],\n      ['check', 'اضغط «حاضر» أو «غائب» جنب كل طالب — الحفظ فوري مفيش زر حفظ.'],\n      ['check', 'خلصت؟ اضغط «إتمام الحضور والمتابعة» فوق وتكمّل باقي التبويبات.'],\n    ],",
"steps: [\n      ['calendar', 'من «الحصص» افتح حصة النهاردة.', 'From Sessions, open today\\'s session.'],\n      ['users', 'تبويب «الحضور» بيفتح على طول — لستة الطلاب قدامك.', 'The Attendance tab opens right away — your student list is there.'],\n      ['check', 'اضغط «حاضر» أو «غائب» جنب كل طالب — الحفظ فوري مفيش زر حفظ.', 'Tap Present or Absent next to each student — it saves instantly, no save button.'],\n      ['check', 'خلصت؟ اضغط «إتمام الحضور والمتابعة» فوق وتكمّل باقي التبويبات.', 'Done? Press Complete attendance above and continue through the tabs.'],\n    ],")
s = s.replace("steps: [\n      ['users', 'افتح تبويب «الطلاب».'],\n      ['qr', 'اضغط «كروت QR» فوق.'],\n      ['download', 'اختار الستايل والطلاب — الملف بيتجهز ويُحمّل PDF جاهز للطباعة.'],\n    ],",
"steps: [\n      ['users', 'افتح تبويب «الطلاب».', 'Open the Students tab.'],\n      ['qr', 'اضغط «بطاقات QR» فوق.', 'Press QR cards at the top.'],\n      ['download', 'اختار الستايل والطلاب — الملف بيتجهز ويُحمّل PDF جاهز للطباعة.', 'Pick the style and students — the file builds and downloads as a print-ready PDF.'],\n    ],")
s = s.replace("steps: [\n      ['layers', 'افتح «الاتصالات» من «المزيد».'],\n      ['plus', 'اضغط «إضافة اتصالات» واختار الطلاب المطلوب كلامهم.'],\n      ['message', 'كل مكالمة ليها حالة: انتظار / جارٍ / تم — واضغط الرقم يفتح ساعة الهاتف.'],\n    ],",
"steps: [\n      ['layers', 'افتح «المكالمات» من «المزيد».', 'Open Calls from More.'],\n      ['plus', 'اضغط «إضافة اتصالات» واختار الطلاب المطلوب كلامهم.', 'Press Add calls and pick the students you need to call.'],\n      ['message', 'كل مكالمة ليها حالة: انتظار / جارٍ / تم — واضغط الرقم يفتح ساعة الهاتف.', 'Each call has a state: waiting / in progress / done — tap the number to open the phone dialer.'],\n    ],")
s = s.replace("steps: [\n      ['file-text', 'افتح تبويب «التقارير».'],\n      ['qr', 'اختار «روابط البوابة (QR)».'],\n      ['message', 'حدد المستلمين — كل رسالة بتحمل رابط الطالب نفسه فقط.'],\n    ],",
"steps: [\n      ['file-text', 'افتح تبويب «التقارير».', 'Open the Reports tab.'],\n      ['qr', 'اختار «روابط البوابة (QR)».', 'Choose Portal links (QR).'],\n      ['message', 'حدد المستلمين — كل رسالة بتحمل رابط الطالب نفسه فقط.', 'Select the recipients — every message carries only that student\\'s own link.'],\n    ],")
# bilingual UI strings inside the component render
s = s.replace("export default function FeatureNudgeBanner() {\n  const ui = useUI()",
              "export default function FeatureNudgeBanner() {\n  const ui = useUI()\n  const { isArabic } = useLanguage()")
s = s.replace("            {current.text}\n          </p>", "            {isArabic ? current.text : current.textEn}\n          </p>")
s = s.replace(">\n                وريني إزاي\n              </button>", ">\n                {isArabic ? 'وريني إزاي' : 'Show me how'}\n              </button>")
s = s.replace("                {isArabic ? 'جربها الآن' : ''}\n              </button>", "                {isArabic ? 'جربها الآن' : 'Try it now'}\n              </button>")
s = s.replace('>\n                جربها الآن\n              </button>', '>\n                {isArabic ? \'جربها الآن\' : \'Try it now\'}\n              </button>')
s = s.replace(">\n                فهمت — اقفل الشرح\n              </button>", ">\n                {isArabic ? 'فهمت — اقفل الشرح' : 'Got it — close'}\n              </button>")
s = s.replace('title="مش هيقترح الميزة دي تاني على الجهاز ده"\n              >\n                مش محتاجها\n              </button>', 'title={isArabic ? \'مش هيقترح الميزة دي تاني على الجهاز ده\' : \'Won\\\'t suggest this feature again on this device\'}\n              >\n                {isArabic ? \'مش محتاجها\' : \'Not for me\'}\n              </button>')
s = s.replace('title="لاحقاً — الاقتراح الجاي يظهر في جلسة لاحقة"', 'title={isArabic ? \'لاحقاً — الاقتراح الجاي يظهر في جلسة لاحقة\' : \'Later — the suggestion returns in a later session\'}')
s = s.replace('aria-label="إخفاء الاقتراح"', 'aria-label={isArabic ? \'إخفاء الاقتراح\' : \'Dismiss suggestion\'}')
s = s.replace("{current.steps.map(([icon, text], i) => (", "{current.steps.map(([icon, text, textEn], i) => (")
s = s.replace("                    {text}\n                  </span>", "                    {isArabic ? text : textEn}\n                  </span>")
open('src/components/FeatureNudgeBanner.jsx', 'w', encoding='utf-8').write(s)
print("patched FeatureNudgeBanner (bilingual)")

# ── SettingsArea: language-aware day names ──────────────────────────────────
s = open('src/areas/SettingsArea.jsx', encoding='utf-8').read()
s = s.replace("const WEEKDAYS = ['الأحد', 'الاثنين', 'الثلاثاء', 'الأربعاء', 'الخميس', 'الجمعة', 'السبت']",
"""const WEEKDAYS_AR = ['الأحد', 'الاثنين', 'الثلاثاء', 'الأربعاء', 'الخميس', 'الجمعة', 'السبت']
const WEEKDAYS_EN = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday']""")
# inside the component add the language-aware alias
s = s.replace("export default function SettingsArea", "export default function SettingsArea", 1)
s = re.sub(r"(export default function SettingsArea\(\) \{\n)", r"\1  const WEEKDAYS = isArabic ? WEEKDAYS_AR : WEEKDAYS_EN\n", s, count=1)
open('src/areas/SettingsArea.jsx', 'w', encoding='utf-8').write(s)
print("patched SettingsArea weekdays")
# ensure isArabic exists in SettingsArea
s = open('src/areas/SettingsArea.jsx', encoding='utf-8').read()
if 'const isArabic' not in s and 'isArabic }' not in s.split('\n')[0:40].__str__():
    print("NOTE: check isArabic source in SettingsArea")

print("part D done")
