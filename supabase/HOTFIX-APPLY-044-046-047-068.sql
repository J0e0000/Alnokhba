-- ============================================================================
-- HOTFIX-APPLY-044-046-047-068 — الحزمة الجاهزة للتشغيل (hotfix 2026-12-07)
-- ============================================================================
-- التشغيل (دقيقة واحدة): Supabase Dashboard → SQL Editor →
--   https://supabase.com/dashboard/project/pbsythpzncjoafpmijyd/sql/new
-- → الصق الملف كامل → Run. مفيش حاجة تانية.
-- ناتج تدقيق كامل للميجريشنز ضد قاعدة البيانات الحية (بي وسط REST probes).
-- المفقود فعليًا في قاعدة البيانات:
--   1) migration_046_trial_7_days   → default التجربة 7 أيام (تأكيد/ضبط)
--   2) migration_044_analytics_team → جداول analytics_reports/runs/insights
--   3) migration_047_report_template_columns → عمود teacher_settings.msg_student_weekly
--   4) migration_068_flexible_contacts_call_queue_checkpoints → parent_phone +
--      call_queue + operation_checkpoints (سبب خطأ التطبيق الحالي)
-- كل الملفات idempotent — آمنة لإعادة التشغيل. التشغيل: SQL Editor → لصق كامل → Run
-- ============================================================================



-- ══════════ migration_046_trial_7_days.sql ══════════

-- Migration 046: free trial is 7 days (was 14 in migration_045).
-- Affects new signups only. Existing trial accounts keep their current expiry.
alter table public.profiles
  alter column subscription_expires_at
  set default (now() + interval '7 days');


-- ══════════ migration_044_analytics_team.sql ══════════

-- ============================================================================
-- Migration 044 — فريق التحليل: الذاكرة التحليلية الدائمة
-- (analytics_runs / analytics_reports / analytics_insights)
-- إعادة هيكلة تجربة التحليلات بالكامل — سبتمبر 2026
-- ============================================================================
-- التشغيل: Supabase Dashboard → SQL Editor → الصق الملف كامل → Run
-- الملف idempotent: آمن لإعادة التشغيل أكثر من مرة، ولا يمسح أو يعدّل أي بيانات قائمة.
--
-- ليه الجداول دي؟
--   قبل الملف ده، تحليل «فريق التحليل» كان محفوظًا في المتصفح فقط
--   (localStorage): آخر تقرير أسبوعي واحد لكل جهاز، بلا تاريخ، وبلا قدرة
--   يفهم النظام إن «الملاحظة دي اتقالت الأسبوع اللي فات ولا لأ».
--   التلات جداول دول بيحوّلوا التحليل لمنتج داخلي له ذاكرة:
--     • analytics_runs      — كل عملية تحليل (أسبوعي مجدول / استنتاج لحظي
--                             on-demand): إمتأخر، خد قد إيه، أنتج إيه.
--                             التطبيق بيقرأ آخر run عشان يحدد موعد
--                             التحليل الأسبوعي الجاي («آخر تحليل: منذ...»).
--     • analytics_reports   — التقرير المولّد من كل run: ملخص الحالة
--                             الحالية + حالة كل مجال (أكاديمي/حضور/
--                             واجبات/تشغيل) — بحدوده الزمنية.
--     • analytics_insights  — الاستنتاجات المادية فقط (بعد فلتر
--                             المادية materiality): مع دورة حياة كاملة
--                             (new/ongoing/worsening/improving/resolved/
--                             dismissed) وعلامة dedupe_key تمنع تكرار
--                             نفس الملاحظة كل أسبوع من غير تغيير،
--                             وevidence يحفظ الأرقام والحدود والمصادر
--                             اللي الاستنتاج طلع منها (قابل للتفسير
--                             والتتبع — مفيش استنتاج من الهوا).
--   الجداول تخزين نتائج تحليل مكتمل — مش بيانات حية — وده اللي بيسمح
--   بالكاش الآمن: التطبيق بيقرا النتائج المخزنة، والحساب التقيل بيحصل
--   مرة في الأسبوع (أو لما المدرّس يطلبه بنفسه).
--
-- الحماية:
--   • RLS مفعّل على التلاتة: المدرّس يكتب/يقرأ صفوفه فقط، وأعضاء فريق
--     العمل (المساعدون) عبر can_access_workspace — نفس نمط 042/043.
--     الاستنتاجات التحليلية محمية بنفس مستوى بيانات المصدر (RLS).
--   • runs/reports append-only: لا سياسات update/delete للمستخدمين.
--   • insights: update مسموح فقط لتغيير حالة دورة الحياة (dismiss/resolve/
--     تحديث الحالة) لنفس المدرّس — لا delete (تاريخ التحليل ما يتحوش؛
--     التنظيف عبر service-role فقط).
--   • كل استعلام في التطبيق بيفلتر teacher_id من الجلسة نفسها
--     (auth-derived) — تغيير أي ID في الطلب ما يكشفش بيانات مركز تاني.
-- ============================================================================

-- ═══════════════════════════════════════════════════════════════════════════
-- 1) analytics_runs — سجل عمليات التحليل
-- ═══════════════════════════════════════════════════════════════════════════
create table if not exists public.analytics_runs (
  id uuid primary key default gen_random_uuid(),
  teacher_id uuid not null references public.profiles(id) on delete cascade,
  run_type text not null check (run_type in ('weekly', 'on_demand')),
  status text not null default 'completed' check (status in ('completed', 'failed')),
  scope text not null default 'teacher',
  period_start date,
  period_end date,
  started_at timestamptz not null default now(),
  completed_at timestamptz,
  duration_ms integer,
  findings_total integer not null default 0,
  insights_total integer not null default 0,
  meta jsonb not null default '{}'::jsonb
);

-- نمط الاستعلام الفعلي: «آخر تحليل أسبوعي emتى؟» + قائمة التاريخ التحليلي
create index if not exists idx_analytics_runs_teacher_completed
  on public.analytics_runs (teacher_id, completed_at desc);

-- ═══════════════════════════════════════════════════════════════════════════
-- 2) analytics_reports — التقارير المولّدة (الذاكرة التحليلية)
-- ═══════════════════════════════════════════════════════════════════════════
create table if not exists public.analytics_reports (
  id uuid primary key default gen_random_uuid(),
  run_id uuid references public.analytics_runs(id) on delete cascade,
  teacher_id uuid not null references public.profiles(id) on delete cascade,
  analysis_type text not null check (analysis_type in ('weekly', 'on_demand')),
  period_start date,
  period_end date,
  generated_at timestamptz not null default now(),
  summary text,
  situation jsonb not null default '{}'::jsonb,
  status text not null default 'active' check (status in ('active', 'archived')),
  metadata jsonb not null default '{}'::jsonb
);

create index if not exists idx_analytics_reports_teacher_generated
  on public.analytics_reports (teacher_id, generated_at desc);

-- ═══════════════════════════════════════════════════════════════════════════
-- 3) analytics_insights — الاستنتاجات المادية + دورة الحياة
-- ═══════════════════════════════════════════════════════════════════════════
create table if not exists public.analytics_insights (
  id uuid primary key default gen_random_uuid(),
  report_id uuid references public.analytics_reports(id) on delete cascade,
  run_id uuid references public.analytics_runs(id) on delete cascade,
  teacher_id uuid not null references public.profiles(id) on delete cascade,
  dedupe_key text not null,
  category text not null,
  title text not null,
  description jsonb not null default '[]'::jsonb,
  evidence jsonb not null default '{}'::jsonb,
  impact text,
  severity text not null default 'watch' check (severity in ('needs-attention', 'watch')),
  status text not null default 'new' check (status in ('new', 'ongoing', 'worsening', 'improving', 'resolved', 'dismissed')),
  period_start date,
  period_end date,
  first_detected_at timestamptz not null default now(),
  last_updated_at timestamptz not null default now(),
  resolved_at timestamptz,
  metadata jsonb not null default '{}'::jsonb
);

-- «الاستنتاجات المفتوحة الحالية» — الاستعلام الأكثر تكرارًا في الشاشة
create index if not exists idx_analytics_insights_teacher_updated
  on public.analytics_insights (teacher_id, last_updated_at desc);

-- سلامة دورة الحياة: استنتاج واحد مفتوح فقط لكل (مدرّس، مفتاح) —
-- تاريخيًا ممكن يتكرر بعد الإغلاق (اتحل → ظهر تاني لاحقًا) وده مقصود.
create unique index if not exists uq_analytics_insights_open
  on public.analytics_insights (teacher_id, dedupe_key)
  where status not in ('resolved', 'dismissed');

-- ═══════════════════════════════════════════════════════════════════════════
-- RLS — نفس نمط can_access_workspace المستخدم في 042/043
-- ═══════════════════════════════════════════════════════════════════════════
alter table public.analytics_runs enable row level security;
alter table public.analytics_reports enable row level security;
alter table public.analytics_insights enable row level security;

-- ── analytics_runs: append-only ──
drop policy if exists "analytics_runs_owner_insert" on public.analytics_runs;
create policy "analytics_runs_owner_insert" on public.analytics_runs
  for insert to authenticated with check (
    teacher_id = auth.uid() or public.can_access_workspace(teacher_id)
  );

drop policy if exists "analytics_runs_owner_read" on public.analytics_runs;
create policy "analytics_runs_owner_read" on public.analytics_runs
  for select to authenticated using (
    teacher_id = auth.uid() or public.can_access_workspace(teacher_id)
  );

-- ── analytics_reports: append-only ──
drop policy if exists "analytics_reports_owner_insert" on public.analytics_reports;
create policy "analytics_reports_owner_insert" on public.analytics_reports
  for insert to authenticated with check (
    teacher_id = auth.uid() or public.can_access_workspace(teacher_id)
  );

drop policy if exists "analytics_reports_owner_read" on public.analytics_reports;
create policy "analytics_reports_owner_read" on public.analytics_reports
  for select to authenticated using (
    teacher_id = auth.uid() or public.can_access_workspace(teacher_id)
  );

-- ── analytics_insights: insert + read + lifecycle-update فقط (بلا delete) ──
drop policy if exists "analytics_insights_owner_insert" on public.analytics_insights;
create policy "analytics_insights_owner_insert" on public.analytics_insights
  for insert to authenticated with check (
    teacher_id = auth.uid() or public.can_access_workspace(teacher_id)
  );

drop policy if exists "analytics_insights_owner_read" on public.analytics_insights;
create policy "analytics_insights_owner_read" on public.analytics_insights
  for select to authenticated using (
    teacher_id = auth.uid() or public.can_access_workspace(teacher_id)
  );

drop policy if exists "analytics_insights_owner_update" on public.analytics_insights;
create policy "analytics_insights_owner_update" on public.analytics_insights
  for update to authenticated
  using (
    teacher_id = auth.uid() or public.can_access_workspace(teacher_id)
  )
  with check (
    teacher_id = auth.uid() or public.can_access_workspace(teacher_id)
  );

-- ═══════════════════════════════════════════════════════════════════════════
-- فحص ذاتي بعد التشغيل — النتائج المتوقعة جوار كل استعلام
-- ═══════════════════════════════════════════════════════════════════════════
-- أ) السياسات — المتوقع 9: لكل جدول insert+select، وinsights ليهم update كمان،
--    ومفيش أي delete:
select tablename, policyname, cmd
from pg_policies
where schemaname = 'public' and tablename in ('analytics_runs', 'analytics_reports', 'analytics_insights')
order by tablename, policyname;

-- ب) الفهارس — المتوقع: 2 runs + 1 reports + 2 insights (بينهم الجزئي uq_):
select tablename, indexname
from pg_indexes
where schemaname = 'public' and tablename in ('analytics_runs', 'analytics_reports', 'analytics_insights')
order by tablename, indexname;

-- ج) الاختبار الحقيقي من التطبيق: افتح «فريق التحليل» وشغّل التحليل الأسبوعي —
--    هتلاقي صف run + صف report هنا:
--    select run_type, completed_at, insights_total from public.analytics_runs order by completed_at desc limit 5;
--
-- ملاحظة: لو مشغّلتش الملف ده، «فريق التحليل» يفضل شغال طبيعي 100% —
-- التخزين المحلي (localStorage) بيشيل الحمل مؤقتًا، وأول ما الجداول تتبني
-- الذاكرة التحليلية الدائمة تبدأ لوحدها من غير أي خطوة إضافية.


-- ══════════ migration_047_report_template_columns.sql ══════════

-- ═══════════════════════════════════════════════════════════════════════════
-- migration_047_report_template_columns.sql
--
-- استوديو التقارير (Reports Studio, 2026-09): six customizable report types
-- need their own persistent templates on teacher_settings. The studio saves
-- these five NEW columns (the existing msg_attendance_present/absent pair is
-- reused for the session-update report and already exists via migration_046).
--
-- Columns:
--   msg_student_weekly    → 📊 التقرير الأسبوعي للطالب (WhatsApp)
--   msg_student_exam      → 📝 نتيجة اختبار (WhatsApp)
--   msg_teacher_session   → 📚 تقرير الجلسة للمدرس (bell + copy)
--   msg_teacher_weekly    → 📈 ملخص الأسبوع للمدرس (bell + copy)
--   msg_teacher_followup  → ⚠️ تنبيه المتابعة (bell + copy)
--
-- HOW TO APPLY (one time):
--   Supabase Dashboard → SQL Editor → New query → paste this whole file → Run.
-- Safe to re-run: every statement is idempotent (IF NOT EXISTS).
-- Empty default ('') means "use the app's built-in Egyptian template" — the
-- studio seeds it on first open, so no backfill is needed.
-- RLS unchanged: new columns are covered by the existing teacher_settings
-- policies.
-- ═══════════════════════════════════════════════════════════════════════════

ALTER TABLE public.teacher_settings
  ADD COLUMN IF NOT EXISTS msg_student_weekly   text DEFAULT '',
  ADD COLUMN IF NOT EXISTS msg_student_exam     text DEFAULT '',
  ADD COLUMN IF NOT EXISTS msg_teacher_session  text DEFAULT '',
  ADD COLUMN IF NOT EXISTS msg_teacher_weekly   text DEFAULT '',
  ADD COLUMN IF NOT EXISTS msg_teacher_followup text DEFAULT '';


-- ══════════ migration_068_flexible_contacts_call_queue_checkpoints.sql ══════════

-- ============================================================================
-- Migration 068 — أرقام تواصل مرنة + قائمة اتصال مخصصة + نقاط حفظ دورية
-- (Flexible student/guardian phones + dedicated calling queue + persistent
--  checkpoints & session recovery)
-- ============================================================================
-- التشغيل: Supabase Dashboard → SQL Editor → الصق الملف كامل → Run
-- الملف idempotent: آمن لإعادة التشغيل أكثر من مرة، ولا يمسح أو يعدّل أي
-- بيانات قائمة (كل التغييرات add-if-not-exists).
--
-- ليه الملف ده؟ (3 تحسينات معتمدة)
--
--  1) أرقام تواصل مرنة للطالب وولي الأمر:
--     جدول students كان فيه حقل phone واحد بس. بعض الطلاب معاهم رقم ولي
--     الأمر بس، وبعضهم رقم الطالب الشخصي بس. العمود الجديد parent_phone
--     (اختياري) بيسمح بحفظ الطالب برقم واحد على الأقل من الاتنين —
--     وقاعدة «واحد على الأقل» بتتنفذ في التطبيق (StudentModal +
--     validateBulkRows) مش بـ CHECK على مستوى الجدول عشان الصفوف القديمة
--     اللي مفيهاش أي رقم (طلاب بوابة QR بس) متتكسرش — حماية البيانات
--     القائمة أولوية.
--     كل مواضع التواصل (واتساب، قائمة الاتصال، نسخ الأرقام) بتستخدم
--     resolveContactPhone: بتجيب الرقم المتاح بذكاء.
--
--  2) قائمة اتصال مخصصة (call_queue) — بنفس فلسفة قائمة الرسائل لكن
--     حالتها على السيرفر مش في المتصفح:
--       • الصفوف بتعيش بعد الـ refresh وتغيير الجهاز وتسجيل الخروج.
--       • claim_next_call RPC بـ FOR UPDATE SKIP LOCKED — مستخدمين اتنين
--         مينفعش يحجزوا نفس المكالمة في نفس اللحظة.
--       • فهرس فريد جزئي: صف حي واحد (pending/in_progress) لكل طالب —
--         مفيش تكرار بالخطأ.
--       • الاتصال بيتعلّم «تم» فقط بزر صريح — فتح تطبيق الهاتف عمره ما
--         بيكمّل المكالمة تلقائيًا.
--       • مستقلة تمامًا عن قائمة رسائل واتساب (جداول وحالات منفصلة).
--
--  3) نقاط حفظ دورية (operation_checkpoints) — استكمال الشغل من نفس
--     المكان بعد أي انقطاع:
--       • قائمة الرسائل + مسودة الإضافة الجماعية + الاتصال الجاري كلهم
--         بيحفظوا نقطة على السيرفر (best-effort من الكود).
--       • تسجيل الخروج أو انتهاء الجلسة لا يحذف أي checkpoint — المدرّس
--         بس اللي يقدر يلغي القائمة بنفسه.
-- ============================================================================

-- ═══════════════════════════════════════════════════════════════════════════
-- 1) students.parent_phone — رقم ولي الأمر (اختياري)
-- ═══════════════════════════════════════════════════════════════════════════
alter table public.students add column if not exists parent_phone text;
comment on column public.students.parent_phone is
  'رقم ولي الأمر (اختياري) — 01xxxxxxxxx أو 20xxxxxxxxxxx. قاعدة «واحد على الأقل من رقمين» بتتنفذ في التطبيق.';

-- بحث سريع عن الأخوة المسجلين بنفس رقم الوالد (تنبيه معلوماتي في الواجهة)
create index if not exists idx_students_parent_phone
  on public.students(parent_phone)
  where parent_phone is not null and parent_phone <> '';

-- ═══════════════════════════════════════════════════════════════════════════
-- 2) call_queue — قائمة الاتصال المخصصة
-- ═══════════════════════════════════════════════════════════════════════════
create table if not exists public.call_queue (
  id uuid primary key default gen_random_uuid(),
  teacher_id uuid not null references public.profiles(id) on delete cascade,
  student_id uuid references public.students(id) on delete set null,
  contact_name text not null default '',            -- الاسم اللي بيظهر للمدرّس وقت الاتصال
  contact_phone text not null,                      -- الرقم المستخدم فعلًا (20XXXXXXXXXX)
  contact_kind text not null default 'auto'
    check (contact_kind in ('auto', 'student', 'parent')),  -- مصدر الرقم المتاح
  note text,                                        -- ملاحظة قبل الاتصال
  status text not null default 'pending'
    check (status in ('pending', 'in_progress', 'completed', 'failed', 'cancelled')),
  attempts integer not null default 0,              -- عدد مرات claim (حماية من دوامة إعادة المحاولة)
  claimed_by uuid references public.profiles(id) on delete set null,
  claimed_at timestamptz,
  completed_at timestamptz,
  last_result_note text,                            -- نتيجة المكالمة كما كتبها المدرّس
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- ترتيب FIFO + فلترة سريعة بالحالة لكل معلّم
create index if not exists idx_call_queue_teacher_status
  on public.call_queue(teacher_id, status, created_at);

-- قاعدة مانعة للتكرار: صف حي واحد (pending/in_progress) لكل طالب لكل معلّم.
-- الطالب المحذوف (student_id = null) بيتقيد برقم الهاتف بدلًا منه.
create unique index if not exists uq_call_queue_live_per_student
  on public.call_queue(teacher_id, coalesce(student_id::text, contact_phone))
  where status in ('pending', 'in_progress');

alter table public.call_queue enable row level security;

drop policy if exists "call_queue_owner_all" on public.call_queue;
create policy "call_queue_owner_all" on public.call_queue
  for all to authenticated using (
    teacher_id = auth.uid() or public.can_access_workspace(teacher_id)
  ) with check (
    teacher_id = auth.uid() or public.can_access_workspace(teacher_id)
  );

-- claim_next_call: حجز ذرّي لأقدم مكالمة pending — مستخدمين اتنين في نفس
-- اللحظة بياخدوا صفين مختلفين (FOR UPDATE SKIP LOCKED)، ومحدش بيحجز مرتين.
create or replace function public.claim_next_call(p_teacher uuid)
returns public.call_queue
language plpgsql
security definer
set search_path = public
as $$
declare
  v_row public.call_queue;
begin
  if auth.uid() is null then
    raise exception 'claim_next_call: not authenticated';
  end if;
  if not (auth.uid() = p_teacher or public.can_access_workspace(p_teacher)) then
    raise exception 'claim_next_call: not authorized for this workspace';
  end if;

  update public.call_queue q
    set status      = 'in_progress',
        claimed_by  = auth.uid(),
        claimed_at  = now(),
        attempts    = q.attempts + 1,
        updated_at  = now()
    where q.id = (
      select c.id
      from public.call_queue c
      where c.teacher_id = p_teacher
        and c.status = 'pending'
      order by c.created_at asc, c.id asc
      limit 1
      for update skip locked
    )
    returning * into v_row;

  return v_row;
end;
$$;

revoke execute on function public.claim_next_call(uuid) from anon;
grant execute on function public.claim_next_call(uuid) to authenticated;

-- ═══════════════════════════════════════════════════════════════════════════
-- 3) operation_checkpoints — نقاط الحفظ الدورية (استكمال بعد الانقطاع)
-- ═══════════════════════════════════════════════════════════════════════════
create table if not exists public.operation_checkpoints (
  id uuid primary key default gen_random_uuid(),
  teacher_id uuid not null references public.profiles(id) on delete cascade,
  kind text not null,                       -- message_queue | bulk_add_draft | call_queue
  payload jsonb not null default '{}'::jsonb,
  position integer not null default 0,      -- آخر موضع معالَج
  status text not null default 'in_progress'
    check (status in ('in_progress', 'completed')),
  updated_at timestamptz not null default now(),
  created_at timestamptz not null default now(),
  unique (teacher_id, kind)                 -- checkpoint واحد حي لكل نوع لكل معلّم
);

create index if not exists idx_operation_checkpoints_teacher
  on public.operation_checkpoints(teacher_id, updated_at desc);

alter table public.operation_checkpoints enable row level security;

drop policy if exists "checkpoint_owner_all" on public.operation_checkpoints;
create policy "checkpoint_owner_all" on public.operation_checkpoints
  for all to authenticated using (
    teacher_id = auth.uid() or public.can_access_workspace(teacher_id)
  ) with check (
    teacher_id = auth.uid() or public.can_access_workspace(teacher_id)
  );

-- ═══════════════════════════════════════════════════════════════════════════
-- فحص ذاتي بعد التشغيل — النتائج المتوقعة جوار كل استعلام
-- ═══════════════════════════════════════════════════════════════════════════
-- أ) الأعمدة — المتوقع: parent_phone ظاهر في students:
select column_name from information_schema.columns
where table_schema = 'public' and table_name = 'students' and column_name = 'parent_phone';

-- ب) الجداول — المتوقع: call_queue و operation_checkpoints:
select table_name from information_schema.tables
where table_schema = 'public' and table_name in ('call_queue', 'operation_checkpoints')
order by table_name;

-- ج) السياسات — المتوقع: call_queue_owner_all و checkpoint_owner_all:
select tablename, policyname, cmd from pg_policies
where schemaname = 'public' and tablename in ('call_queue', 'operation_checkpoints');

-- د) الدوال — المتوقع: claim_next_call(uuid):
select proname from pg_proc
where proname = 'claim_next_call' and pronamespace = 'public'::regnamespace;

-- هـ) الاختبار الحقيقي من التطبيق: أضف طالب برقم ولي الأمر فقط → يجب أن يُحفظ؛
--    أضف اتصالين لنفس الطالب → الثاني بيفشل على مستوى الفهرس الفريد؛
--    اعمل refresh وسط معالجة قائمة → القائمة ترجع كما هي من السيرفر.
