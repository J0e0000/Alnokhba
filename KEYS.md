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

## 4) حالة الميجريشنز — ✅ مكتملة بالكامل (2026-12-07)

تمت مراجعة كل ملفات `supabase/migration_*.sql` (75 ملف) ضد قاعدة البيانات الحية.

**الحزمة الأخيرة اتشغّلت بنجاح (2026-12-07) عبر Supabase Management API**
باستخدام Personal Access Token (متجدد من https://supabase.com/dashboard/account/tokens
ومش متخزن في الريبو): الملف `supabase/HOTFIX-APPLY-044-046-047-068.sql` اتنفّذ
كامل، وتحقق كل عنصر live:

| العنصر | الحالة بعد التشغيل |
|---|---|
| جداول `analytics_runs` / `analytics_reports` / `analytics_insights` (044) | ✅ موجودة + أعمدة `dedupe_key`/`run_type`/`status`/`teacher_id` |
| default تجربة 7 أيام على `profiles.subscription_expires_at` (046) | ✅ `(now() + '7 days'::interval)` |
| عمود `teacher_settings.msg_student_weekly` (047) | ✅ موجود |
| عمود `students.parent_phone` (068) | ✅ موجود |
| جداول `call_queue` / `operation_checkpoints` (068) | ✅ موجودة + دالة `claim_next_call` |

**التدقيق النهائي الشامل:** كل جدول مُصرّح به في أي ملف ميجريشن (35 جدول
مميز) اتأكد إنه موجود live — مفيش أي جدول ناقص من أي ميجريشن قديم أو جديد
(قاعدة البيانات فيها 77 جدول public إجمالًا).

**إكمال ميجريشن 067 (2026-12-08):** فهرس `idx_students_code` على
`students(code)` كان الناقص الوحيد — اتنشأ عبر Management API
(`create index if not exists`) واتأكد live. سياسات RLS الثلاثة من نفس
الميجريشن (`students_workspace_access` / `payments_workspace_access` /
سياسات التوكن) كانت موجودة خلاص — 9/9 من دوال RPC الأساسية live.

**حالة الـ hotfix (2026-12-07):** تسجيل الطلاب وكتابة الأرقام شغالين في
الإنتاج — والآن بعد تشغيل الحزمة، رقم ولي الأمر بيتحفظ في عموده المخصص
`parent_phone`، وقائمة الاتصال على السيرفر ونقاط الحفظ وفريق التحليل كلهم
مفعّلين بالكامل من غير أي deploy إضافي (الواجهة بتكتشف الأعمدة تلقائيًا).

---
*ملف `.env.production` داخل `frontend/` مُضاف للريبو بقصد (private repo) بأمر
صاحب المنتج — المفتاح الـ publishable عمومي بطبيعته ومش سر.*
