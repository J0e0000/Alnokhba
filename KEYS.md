# 🔑 سجل المفاتيح الرسمي — النخبة Edu (Alnokhba)

> آخر تحديث: 2026-12-07 — تم التحقق من كل المفاتيح دي ضد قاعدة البيانات الحية
> (REST probes رجعت 200 OK على جداول profiles/students/groups).

دي الوثيقة الرسمية لكل المفاتيح المستخدمة في المشروع، بأمر صاحب المنتج:
«save them with you in a file in the github (it's already private) then use it
and save all the keys you have».

---

## 1) Supabase — قاعدة البيانات

| العنصر | القيمة |
|---|---|
| Project ref | `pbsythpzncjoafpmijyd` |
| URL | `https://pbsythpzncjoafpmijyd.supabase.co` |
| Publishable key (عام بطبيعته — بينشر في كل client bundle) | `sb_publishable_rxPYaugTvgGTF8ZNOJu5Tg_CODwQ9GS` |
| الحالة | ✅ متحقق منها live بتاريخ 2026-12-07 (GET /rest/v1/profiles → 200) |

**مكان التوصيل في الكود:**
- `frontend/.env.production` — `VITE_SUPABASE_URL` + `VITE_SUPABASE_ANON_KEY`
- الواجهة بتقرأهم من `frontend/src/lib/supabaseClient.js` عبر `import.meta.env.VITE_SUPABASE_URL / VITE_SUPABASE_ANON_KEY`

## 2) مفاتيح عامة أخرى بتستخدمها الواجهة

| المتغير | القيمة | ملاحظة |
|---|---|---|
| `VITE_PUBLIC_SITE_URL` | `https://al-nokhbba.vercel.app` | موقع الإنتاج (default موجود أيضًا في `src/marketing/config.js` و `src/lib/renewalReceipt.js`) |
| `VITE_VAPID_PUBLIC_KEY` | `BHs4HM9zxJ4kZ9mo5Jnja-CD7P-4nTneMzTvkJtS9yJFxju5BodrRdOA4ConevV7A6tfX48x5iYk1Etu0_Ecb_c` | مفتاح Web Push **العام** (default baked في `src/lib/pushNotifications.js`) — المفتاح العام آمن للنشر بطبيعته |

## 3) مفاتيح حساسة — مقصود إنها مش متخزنة في الريبو

المفاتيح دي بتتولد من Supabase Dashboard ومش بتتخزن في الملفات أبدًا:

| المفتاح | لينك الإصدار | استخدامه |
|---|---|---|
| Personal Access Token (Management API) | https://supabase.com/dashboard/account/tokens | تشغيل الميجريشنز برمجيًا |
| Database password / Connection string | https://supabase.com/dashboard/project/pbsythpzncjoafpmijyd/settings/database | اتصال Postgres مباشر |
| service_role / secret keys | https://supabase.com/dashboard/project/pbsythpzncjoafpmijyd/settings/api | عمليات backend حساسة |

## 4) حالة الميجريشنز (تدقيق 2026-12-07)

تمت مراجعة كل ملفات `supabase/migration_*.sql` (75 ملف) ضد قاعدة البيانات الحية.

**✅ متطبقة** — كل الجداول والأعمدة الأساسية موجودة: من 002 حتى 067 (بما فيها
050 المراكز، 055/056/057 الامتحانات والواجبات، 064 المجموعات المتعددة، 066 الدمج)
+ جداول 049/060 الخاصة موجودة (permission-denied مقصود — مفيش grant لـ anon).

**⚠️ ناقصة — مستنية تشغيل:**

| الملف | الناقص في قاعدة البيانات |
|---|---|
| `supabase/migration_044_analytics_team.sql` | جداول `analytics_reports` / `analytics_runs` / `analytics_insights` |
| `supabase/migration_047_report_template_columns.sql` | عمود `teacher_settings.msg_student_weekly` |
| `supabase/migration_068_flexible_contacts_call_queue_checkpoints.sql` | عمود `students.parent_phone` + جداول `call_queue` / `operation_checkpoints` — **وده سبب خطأ التطبيق الحالي** لأن الواجهة بتستخدمهم فعليًا |
| `supabase/migration_046_trial_7_days.sql` | ضبط default تجربة 7 أيام على `profiles.subscription_expires_at` (idempotent — يُشغَّل للتأكيد) |

**طريقة الإغلاق (أي واحدة من الاتنين):**
1. إعطاء الوكيل Personal Access Token من لينك الإصدار فوق — يُشغّل الملفات
   بالترتيب (046 → 044 → 047 → 068) ويُعيد التدقيق تلقائيًا.
2. أو يدويًا (دقيقة واحدة): Supabase Dashboard → SQL Editor →
   https://supabase.com/dashboard/project/pbsythpzncjoafpmijyd/sql/new
   → الصق ملف **`supabase/HOTFIX-APPLY-044-046-047-068.sql`** كامل → Run.
   الملف بيجمّع الأربعة بالترتيب الصح وكلهم idempotent (آمنين لإعادة التشغيل).
   بعد التشغيل المميزات اللي محتاجاهم بيشتغلوا لوحدهم من غير deploy جديد
   (الواجهة بتفحص الأعمدة لما تفتح).

**حالة الـ hotfix (2026-12-07):** الواجهة بتشتغل مع قاعدة البيانات الحية زي
ما هي — تسجيل الطلاب وكتابة الأرقام شغالين، ورقم ولي الأمر بيتحفظ في `phone`
لو العمود لسه مش موجود. تشغيل الحزمة فوق بيفتح: رقم ولي الأمر في عموده،
قائمة الاتصال على السيرفر، نقاط الحفظ، وفريق التحليل.

---
*ملف `.env.production` داخل `frontend/` مُضاف للريبو بقصد (private repo) بأمر
صاحب المنتج — المفتاح الـ publishable عمومي بطبيعته ومش سر.*
