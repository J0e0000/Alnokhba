-- ============================================================================
-- Migration 060 — أرقام تواصل مرنة + قائمة اتصال + نقاط حفظ دورية
-- (Flexible contacts + Calling queue + Persistent checkpoints)
-- ============================================================================
-- التشغيل: Supabase Dashboard → SQL Editor → الصق الملف كامل → Run
-- الملف idempotent: آمن لإعادة التشغيل أكثر من مرة، ولا يمسح أو يعدّل أي
-- بيانات قائمة (كل التغييرات add-if-not-exists).
--
-- ليه الملف ده؟ (3 تحسينات مطلوبة)
--
--  1) أرقام مرنة للطالب وولي الأمر:
--     الجدول students كان فيه حقل phone واحد بس. بعض الطلاب معاهم رقم
--     ولي الأمر بس، وبعضهم معاهم رقم الطالب الشخصي بس. الحقل الجديد
--     parent_phone + قيد «رقم واحد على الأقل» بيضيفوا المرونة دي على
--     مستوى قاعدة البيانات نفسها، مع الحفاظ على أي سجلات قديمة:
--     القيد بيتضاف NOT VALID — السجلات القديمة (اللي ممكن تكون من غير
--     أي رقم) بتفضل زي ما هي، وأي إضافة/تعديل جديد لازم يحقق الشرط.
--
--  2) قائمة اتصال (call_queue) بنفس فكرة قائمة الرسائل لكن مستقلة تمامًا
--     ومحفوظة على السيرفر من البداية:
--       • كل طلب اتصال له حالة واضحة: pending → in_progress → completed
--         / failed / cancelled.
--       • المطالبة بالعنصر (claim) ذرّية: تحديث مشروط بالحالة pending —
--         مستخدمين متزامنين مش هيعالجوا نفس العنصر، والـ RPC بـ
--         FOR UPDATE SKIP LOCKED بيضمن إن كل مطالبة تاخد عنصر مختلف.
--       • فتح رقم الهاتف (tel:) بيبعت العملية in_progress بس — «مكتمل»
--         بيتسجل بقرار صريح من المعلم مع نتيجة الاتصال، مش بمجرد الضغطة.
--       • كل عنصر بيحفظ مين اتصال (assigned_to) وامتى، وعدد المحاولات،
--         والنتيجة، وآخر خطأ — إعادة المحاولة للفاشل، والإلغاء متاح.
--       • فهرس جزئي unique بيمنع وجود نسختين «حية» لنفس الطالب/الرقم
--         في القائمة في نفس الوقت (حماية من الازدواج).
--
--  3) نقاط حفظ دورية (operation_checkpoints) على السيرفر:
--       • أي عملية طويلة (قائمة رسائل / قائمة اتصال / إضافة جماعية)
--         بتكتب تقدمها هنا كل خطوة معنوية — refresh أو تبديل تاب أو قطع
--         إنترنت أو خروج ودخول ما يضيعوش التقدم.
--       • الحالة محفوظة في قاعدة البيانات (jsonb) مش في المتصفح بس،
--         ومقفولة بـ RLS على user_id = auth.uid().
--       • خروج أو انتهاء الجلسة ما بيحذفش حاجة — المستخدم بيسجل دخول
--         تاني ويلاقي استكمال من نفس النقطة، مع المطابقة مع حالة قاعدة
--         البيانات الفعلية قبل الاستكمال (idempotency).
--
-- الحماية:
--   • RLS مفعّل على الجداول الجديدة: صاحب البيانات فقط، أو أعضاء فريق
--     العمل عبر can_access_workspace — نفس نمط باقي الجداول.
--   • claim_next_call دالة security definer بتتحقق من الوصول داخلها
--     صراحة (كانت RLS بتتلغى مع security definer).
-- ============================================================================

-- ─────────────────────────────────────────────────────────────────────────────
-- 1) students.parent_phone — رقم ولي الأمر / وليّ السن (اختياري)
-- ─────────────────────────────────────────────────────────────────────────────
alter table public.students
  add column if not exists parent_phone text;

-- قيد «رقم واحد على الأقل»: phone (الطالب) أو parent_phone (ولي الأمر).
-- NOT VALID = السجلات القديمة من غير أرقام بتفضل موجودة بدون فقدان بيانات،
-- وكل INSERT/UPDATE جديد بيتقفل لو الاتنين فاضيين.
do $$
begin
  if not exists (
    select 1 from pg_constraint
    where conname = 'students_contact_phone_chk'
      and conrelid = 'public.students'::regclass
  ) then
    alter table public.students
      add constraint students_contact_phone_chk
      check (num_non_nulls(phone, parent_phone) >= 1)
      not valid;
  end if;
end $$;

-- محاولة تحويل القيد لـ VALID — بتنجح بس لو كل السجلات القديمة فيها رقم
-- واحد على الأقل؛ لو في سجلات قديمة من غير أرقام بنسكت بأدب (القيد يفضل
-- يطبّق على الكتابة الجديدة) بدل ما نكسر المايجريشن أو نمسح بيانات.
do $$
begin
  alter table public.students validate constraint students_contact_phone_chk;
  raise notice 'students_contact_phone_chk: VALIDATED (all existing rows have a phone)';
exception when others then
  raise notice 'students_contact_phone_chk: kept NOT VALID — existing rows without phones preserved (%)', sqlerrm;
end $$;

-- فهرس بحث بالأرقام (شاشات البحث والتكرار بيقرأوا الحقلين)
create index if not exists idx_students_parent_phone
  on public.students (teacher_id, parent_phone)
  where parent_phone is not null;

-- ─────────────────────────────────────────────────────────────────────────────
-- 2) call_queue — قائمة الاتصال المخصصة (مستقلة تمامًا عن قائمة الرسائل)
-- ─────────────────────────────────────────────────────────────────────────────
create table if not exists public.call_queue (
  id uuid primary key default gen_random_uuid(),
  teacher_id uuid not null references public.profiles(id) on delete cascade,
  student_id uuid references public.students(id) on delete set null,
  contact_name text not null default '',            -- اسم يظهر للمعلم وقت الاتصال
  contact_phone text not null,                      -- الرقم المستخدم فعلًا (بصيغة 20XXXXXXXXXX)
  contact_kind text not null default 'auto'
    check (contact_kind in ('auto', 'student', 'parent')),  -- مصدر الرقم
  note text,                                        -- ملاحظة قبل الاتصال
  status text not null default 'pending'
    check (status in ('pending', 'in_progress', 'completed', 'failed', 'cancelled')),
  outcome text,                                     -- نتيجة صريحة بتتسجل مع completed
  attempts integer not null default 0,              -- كل claim بيزود واحد
  assigned_to uuid references auth.users(id) on delete set null,
  assigned_at timestamptz,
  completed_at timestamptz,
  last_error text,
  created_by uuid references auth.users(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  seq bigint generated always as identity           -- ترتيب القائمة ثابت حتى لو timestamps متساوية
);

-- فهارس على نمطي الاستعلام الفعليين:
--   • جلب القائمة بترتيبها مع فلتر الحالة
--   • «العناصر اللي أنا بمعالجها دلوقتي»
create index if not exists idx_call_queue_teacher_status_seq
  on public.call_queue (teacher_id, status, seq);
create index if not exists idx_call_queue_assigned_mine
  on public.call_queue (assigned_to, updated_at desc)
  where status = 'in_progress';

-- حماية من الازدواج: مفيش نسختين «حيتين» (pending أو in_progress) لنفس
-- الطالب — وللإدخالات بدون طالب، نفس الرقم — في قائمة نفس المعلم.
create unique index if not exists call_queue_live_unique
  on public.call_queue (
    teacher_id,
    coalesce(student_id::text, 'phone:' || contact_phone)
  )
  where status in ('pending', 'in_progress');

-- updated_at تلقائي (نفس الدالة بيتستخدمها checkpoints تحت)
create or replace function public.nk_touch_updated_at()
returns trigger
language plpgsql
as $$
begin
  new.updated_at = now();
  return new;
end;
$$;

drop trigger if exists call_queue_touch_updated_at on public.call_queue;
create trigger call_queue_touch_updated_at
  before update on public.call_queue
  for each row execute function public.nk_touch_updated_at();

-- RLS — نفس نمط whatsapp_send_log (صاحب البيانات أو عضو فريق مسموح له)
alter table public.call_queue enable row level security;

drop policy if exists "call_queue_owner_read" on public.call_queue;
create policy "call_queue_owner_read" on public.call_queue
  for select to authenticated using (
    teacher_id = auth.uid() or public.can_access_workspace(teacher_id)
  );

drop policy if exists "call_queue_owner_insert" on public.call_queue;
create policy "call_queue_owner_insert" on public.call_queue
  for insert to authenticated with check (
    teacher_id = auth.uid() or public.can_access_workspace(teacher_id)
  );

drop policy if exists "call_queue_owner_update" on public.call_queue;
create policy "call_queue_owner_update" on public.call_queue
  for update to authenticated
  using (teacher_id = auth.uid() or public.can_access_workspace(teacher_id))
  with check (teacher_id = auth.uid() or public.can_access_workspace(teacher_id));

drop policy if exists "call_queue_owner_delete" on public.call_queue;
create policy "call_queue_owner_delete" on public.call_queue
  for delete to authenticated using (
    teacher_id = auth.uid() or public.can_access_workspace(teacher_id)
  );

-- ─────────────────────────────────────────────────────────────────────────────
-- claim_next_call — المطالبة الذرّية بعنصر الاتصال
-- ─────────────────────────────────────────────────────────────────────────────
-- مع p_call_id: المطالبة بعنصر محدد — التحديث مشروط بـ status='pending'
-- فأول مطالبة تكسب، والثانية (متزامنة) ترجع null بدون ما تعالج نفس الصف.
-- بدون p_call_id: أول عنصر pending بترتيب القائمة، بـ FOR UPDATE SKIP
-- LOCKED — معالجان متزامنان بياخدوا عنصرين مختلفين دايمًا.
-- الأمان: security definer لازم يتحقق من الوصول بنفسه (RLS مش بيتطبق جواها).
create or replace function public.claim_next_call(p_call_id uuid default null)
returns public.call_queue
language plpgsql
security definer
set search_path = public
as $$
declare
  v_uid uuid := auth.uid();
  v_row public.call_queue;
begin
  if v_uid is null then
    raise exception 'AUTH_REQUIRED';
  end if;

  if p_call_id is not null then
    update public.call_queue cq
       set status = 'in_progress',
           assigned_to = v_uid,
           assigned_at = now(),
           attempts = cq.attempts + 1,
           updated_at = now()
     where cq.id = p_call_id
       and cq.status = 'pending'
       and (cq.teacher_id = v_uid or public.can_access_workspace(cq.teacher_id))
    returning * into v_row;
    return v_row;   -- null = حد تاني سبق المطالبة بنفس اللحظة
  end if;

  update public.call_queue cq
     set status = 'in_progress',
         assigned_to = v_uid,
         assigned_at = now(),
         attempts = cq.attempts + 1,
         updated_at = now()
   where cq.id = (
     select c.id
       from public.call_queue c
      where c.status = 'pending'
        and (c.teacher_id = v_uid or public.can_access_workspace(c.teacher_id))
      order by c.seq asc
      for update skip locked
      limit 1
   )
  returning * into v_row;
  return v_row;
end;
$$;

revoke execute on function public.claim_next_call(uuid) from anon;
grant execute on function public.claim_next_call(uuid) to authenticated;

-- ─────────────────────────────────────────────────────────────────────────────
-- 3) operation_checkpoints — نقاط الحفظ الدورية للعمليات الطويلة
-- ─────────────────────────────────────────────────────────────────────────────
create table if not exists public.operation_checkpoints (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  op_type text not null
    check (op_type in ('messaging_queue', 'calling_queue', 'bulk_add', 'bulk_operation')),
  op_key text not null default 'default',           -- مفتاح الدفعة (batch id)
  state jsonb not null default '{}'::jsonb,         -- العناصر + الحالات + الفلاتر + المدخلات
  current_index integer not null default 0,         -- موضع المعالجة الحالي
  total_count integer not null default 0,
  completed_count integer not null default 0,
  status text not null default 'active'
    check (status in ('active', 'completed', 'discarded')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- مفتاح فريد لكل (مستخدم، نوع عملية، دفعة) → upsert مباشر من العميل
create unique index if not exists operation_checkpoints_unique
  on public.operation_checkpoints (user_id, op_type, op_key);
create index if not exists idx_checkpoints_user_status
  on public.operation_checkpoints (user_id, status, updated_at desc);

drop trigger if exists checkpoints_touch_updated_at on public.operation_checkpoints;
create trigger checkpoints_touch_updated_at
  before update on public.operation_checkpoints
  for each row execute function public.nk_touch_updated_at();

-- RLS — نقطة الحفظ تخص المستخدم الفعّال نفسه (auth.uid())؛ خروج/انتهاء
-- جلسة ما بيحذفش حاجة، والمستخدم بيلقاها بعد تسجيل الدخول تاني.
alter table public.operation_checkpoints enable row level security;

drop policy if exists "checkpoints_self_all" on public.operation_checkpoints;
create policy "checkpoints_self_all" on public.operation_checkpoints
  for all to authenticated
  using (user_id = auth.uid())
  with check (user_id = auth.uid());

-- ═════════════════════════════════════════════════════════════════════════════
-- فحص ذاتي بعد التشغيل — النتائج المتوقعة جوار كل استعلام
-- ═════════════════════════════════════════════════════════════════════════════
-- أ) عمود ولي الأمر + قيد «رقم واحد على الأقل»:
--    المتوقع: صف parent_phone في العمود الأول، وstudents_contact_phone_chk
--    في العمود الثاني (valid = f طبيعي لو في سجلات قديمة من غير أرقام):
select column_name
from information_schema.columns
where table_schema = 'public' and table_name = 'students' and column_name = 'parent_phone';

select conname, convalidated
from pg_constraint
where conrelid = 'public.students'::regclass and conname = 'students_contact_phone_chk';

-- ب) جداول الميزات — المتوقع: call_queue وoperation_checkpoints:
select table_name from information_schema.tables
where table_schema = 'public' and table_name in ('call_queue', 'operation_checkpoints');

-- ج) السياسات — المتوقع: 4 سياسات call_queue + 1 سياسة checkpoints:
select tablename, policyname, cmd
from pg_policies
where schemaname = 'public'
  and tablename in ('call_queue', 'operation_checkpoints')
order by tablename, policyname;

-- د) دالة المطالبة — المتوقع: claim_next_call موجودة:
select proname from pg_proc
where proname = 'claim_next_call' and pronamespace = 'public'::regnamespace;

-- هـ) الاختبار الحقيقي من التطبيق:
--   1) من شاشة الطلاب حدد طلاب → «أضف لقائمة الاتصال» → اتصل بأول عنصر
--      → أكّد النتيجة — هتلاقي صفوف جديدة هنا:
--      select status, contact_kind, attempts, assigned_at, completed_at
--      from public.call_queue order by seq desc limit 5;
--   2) افتح قائمة إرسال، عالج عنصرين، اعمل refresh — القائمة تكمل من
--      نفس الموضع مع شريط «تم استعادة تقدمك»، وتلاقي نقطة الحفظ هنا:
--      select op_type, op_key, current_index, total_count, status, updated_at
--      from public.operation_checkpoints order by updated_at desc limit 5;
--
-- ملاحظة: لو مشغّلتش الملف ده، التطبيق يشتغل بالسلوك القديم 100% —
-- الكود بيتحقق من وجود الأعمدة/الجداول قبل استخدامها (نفس نمط 064).
