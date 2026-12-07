-- ============================================================================
-- TEST — Migration 068 (أرقام تواصل مرنة + قائمة الاتصال + نقاط الحفظ)
-- ============================================================================
-- التشغيل: Supabase SQL Editor — شغّل migration_068 أولاً، ثم نفّذ الكتل
-- بالترتيب (كل كتلة مستقلة، والمتوقع مكتوب جوار كل استعلام).
-- الأقسام المعلّمة بـ «app-level» قواعدها بتتنفذ في الكود (StudentModal /
-- validateBulkRows / resolveContactPhone) — هنا بنختبر المستوى القاعدي.
-- ملاحظة أمان: الكتل بتشتغل باسم المستخدم الحالي (auth.uid()) عبر
-- set_config('request.jwt.claim.sub') — استبدل <YOUR_USER_UUID> بمعرّف
-- حساب مدرّس متفعل قبل التشغيل.
-- ============================================================================

-- صفر) تجهيز سياق المستخدم (RLS)
-- select set_config('request.jwt.claim.sub', '<YOUR_USER_UUID>', true);

-- ────────────────────────────────────────────────────────────────────────────
-- 1) طالب برقم الطالب فقط → يجب أن يُحفظ (scenario 1)
-- ────────────────────────────────────────────────────────────────────────────
insert into public.students (teacher_id, code, name, phone, parent_phone)
values (auth.uid(), 'T068-A', 'اختبار — رقم الطالب فقط', '201012345678', null)
returning id, name, phone, parent_phone;
-- المتوقع: صف واحد — parent_phone = null والحفظ نجح.

-- ────────────────────────────────────────────────────────────────────────────
-- 2) طالب برقم ولي الأمر فقط → يجب أن يُحفظ (scenario 2)
-- ────────────────────────────────────────────────────────────────────────────
insert into public.students (teacher_id, code, name, phone, parent_phone)
values (auth.uid(), 'T068-B', 'اختبار — ولي الأمر فقط', null, '201298765432')
returning id, name, phone, parent_phone;
-- المتوقع: صف واحد — phone = null والحفظ نجح (قاعدة «واحد على الأقل» في
-- التطبيق؛ القاعدة القاعدية عمدًا لا تمنع الصفوف القديمة بلا أرقام).

-- ────────────────────────────────────────────────────────────────────────────
-- 3) طالب بالرقمين → يُحفظ، وresolveContactPhone في التطبيق بيرجّع رقم
--    الطالب أولًا (scenario 3) — app-level.
-- ────────────────────────────────────────────────────────────────────────────
insert into public.students (teacher_id, code, name, phone, parent_phone)
values (auth.uid(), 'T068-C', 'اختبار — الرقمين', '201012345678', '201298765432')
returning id, phone, parent_phone;

-- ────────────────────────────────────────────────────────────────────────────
-- 4) الطالب بلا أي رقم → يُرفض في التطبيق فقط (scenario 4) — app-level.
--    القاعدة القاعدية تسمح به عمدًا لحماية السجلات القديمة:
insert into public.students (teacher_id, code, name, phone, parent_phone)
values (auth.uid(), 'T068-D', 'اختبار — بلا أرقام (مشروع)', null, null)
returning id, name;
-- المتوقع: الحفظ القاعدي نجاح، لكن واجهة التطبيق تمنعه قبل الوصول لهنا.

-- ────────────────────────────────────────────────────────────────────────────
-- 5) قائمة الاتصال: إضافة + منع التكرار الحي (scenarios 5، 12)
-- ────────────────────────────────────────────────────────────────────────────
with s as (select id from public.students where code = 'T068-C' limit 1)
insert into public.call_queue (teacher_id, student_id, contact_name, contact_phone, contact_kind, note)
select auth.uid(), s.id, 'اختبار اتصال', '201012345678', 'student', 'من سكربت الاختبار' from s
returning id, status, attempts;
-- المتوقع: صف جديد بحالة pending وattempts = 0.

with s as (select id from public.students where code = 'T068-C' limit 1)
insert into public.call_queue (teacher_id, student_id, contact_name, contact_phone, contact_kind)
select auth.uid(), s.id, 'اختبار مكرر', '201012345678', 'student' from s
on conflict do nothing
returning id;
-- المتوقع: 0 صفوف — الفهرس الفريد الجزئي منع التكرار الحي (pending).

-- ────────────────────────────────────────────────────────────────────────────
-- 6) claim_next_call: حجز ذرّي — مستخدمان متزامنان لا يحجزان نفس الصف
--    (scenario 14). شغّل الكتلتين في نافذتين متزامنتين إن أمكن، أو بالترتيب.
-- ────────────────────────────────────────────────────────────────────────────
select * from public.claim_next_call(auth.uid());
-- المتوقع (نافذة أولى): أقدم صف pending بحالة in_progress وattempts = 1
--                       وclaimed_by = المستخدم الحالي.
select count(*) as live_claims from public.call_queue
where teacher_id = auth.uid() and status = 'in_progress';
-- المتوقع: 1 — لو نُفذ الـ claim مرتين، الإرجاع مرتان لصفّين مختلفين أو
--          صف واحد + null (لا يوجد تكرار لنفس الصف).

-- ────────────────────────────────────────────────────────────────────────────
-- 7) إكمال المكالمة يدويًا فقط (مفتاح «تم الاتصال» الصريح) + إعادة المحاولة
--    للفاشل (scenario 5)
-- ────────────────────────────────────────────────────────────────────────────
update public.call_queue
set status = 'completed', completed_at = now(), last_result_note = 'ردّ وأكّد الحضور'
where teacher_id = auth.uid() and status = 'in_progress'
returning id, status, last_result_note;
-- المتوقع: الصف المحجوز صار completed مع النتيجة.

update public.call_queue
set status = 'failed', completed_at = now(), last_result_note = 'ما ردّش'
where teacher_id = auth.uid() and code_note_marker is null and status = 'pending'
returning id;
-- (لو مفيش صفوف pending، النتيجة 0 صفوف — طبيعي.)

update public.call_queue
set status = 'pending', claimed_by = null, claimed_at = null
where teacher_id = auth.uid() and status = 'failed'
returning id, status;
-- المتوقع: الفاشل رجع pending — إعادة المحاولة بتحافظ على محاولاته.

-- ────────────────────────────────────────────────────────────────────────────
-- 8) نقاط الحفظ: upsert مكرر = صف واحد لكل (teacher_id, kind) — الاستئناف
--    بعد الـ refresh وتسجيل الخروج (scenarios 6، 7، 8، 10، 11)
-- ────────────────────────────────────────────────────────────────────────────
insert into public.operation_checkpoints (teacher_id, kind, payload, position, status)
values (auth.uid(), 'message_queue',
        '{"open": true, "items": [{"key":"s1"},{"key":"s2"}], "index": 1, "status": ["sent","pending"]}'::jsonb,
        1, 'in_progress')
on conflict (teacher_id, kind) do update
  set payload = excluded.payload, position = excluded.position, updated_at = now()
returning id, kind, position;
-- المتوقع: صف واحد.

insert into public.operation_checkpoints (teacher_id, kind, payload, position, status)
values (auth.uid(), 'message_queue',
        '{"open": true, "items": [{"key":"s1"},{"key":"s2"}], "index": 2, "status": ["sent","sent"]}'::jsonb,
        2, 'in_progress')
on conflict (teacher_id, kind) do update
  set payload = excluded.payload, position = excluded.position, updated_at = now()
returning id, position;
-- المتوقع: نفس الصف اتحدّث — position = 2 (مفيش صفين حيّين لنفس النوع).

select teacher_id, kind, status, updated_at from public.operation_checkpoints
where teacher_id = auth.uid();
-- المتوقع: صف واحد لكل kind مستخدم — وتسجيل الخروج/انتهاء الجلسة لا يحذفه
--          (الحذف فقط بمسح صريح من المستخدم أو إكمال العملية).

-- ────────────────────────────────────────────────────────────────────────────
-- 9) عزل القائمتين (scenario 13): call_queue وwhatsapp_send_log جداول
--    منفصلة — عدّ الاثنين قبل وبعد أي إجراء في قائمة الاتصال:
select
  (select count(*) from public.call_queue where teacher_id = auth.uid()) as call_rows,
  (select count(*) from public.whatsapp_send_log where teacher_id = auth.uid()) as msg_rows;
-- المتوقع: الإجراءات في قائمة الاتصال تغيّر call_rows فقط — msg_rows ثابتة.

-- ────────────────────────────────────────────────────────────────────────────
-- 10) تنظيف بيانات الاختبار
-- ────────────────────────────────────────────────────────────────────────────
delete from public.students where code like 'T068-%';
delete from public.operation_checkpoints where teacher_id = auth.uid() and kind = 'message_queue';
-- (call_queue rows cascade with students; operation_checkpoints تُمسح يدويًا.)
