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
