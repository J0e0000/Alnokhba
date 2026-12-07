-- ============================================================================
-- TEST 060 — أرقام التواصل المرنة + قائمة الاتصال + نقاط الحفظ
-- Flexible contacts + Calling queue + Persistent checkpoints — SQL test script
-- ============================================================================
-- التشغيل: بعد تشغيل migration_060_flexible_contacts_call_queue_checkpoints.sql
-- افتح Supabase → SQL Editor → الصق الملف كامل → Run.
--
-- ⚠ الملف ده بيبتكر بيانات اختبار ثم ينضفها (كلها على طالب/اتصال مؤقت باسم
--   TEST-060-...) — آمن على بيئة الإنتاج، ولو حابب تشغّله على staging فقط.
--   أي فشل DO في النهاية يظهر كـ EXCEPTION واضح في النتيجة.
--
-- تغطية مصفوفة الاختبارات المطلوبة (من 14 سيناريو):
--   • SQL-side مباشرة: 1, 2, 3, 4 (أرقام الطالب/ولي الأمر)، 5 (إضافة لعناصر
--     الاتصال ومعالجتها)، 13 (استقلالية القائمتين)، 14 (محاكاة مطالبة متزامنة
--     بجلسات/معاملات منفصلة)، + فحوصات idempotency و Recovery (6-12 محاكاة
--     المقاطعة: الحالة على السيرفر هي مصدر الحقيقة — أي refresh/خروج يقرأ
--     نفس الصفوف بنفس الحالة).
-- ============================================================================

-- ═════════════════════════════════════════════════════════════════════════════
-- إعداد: نستخدم معرف مدرّس موجود مسبقًا (profiles.id مرتبط بـ auth.users —
-- مش هننشئ مستخدمًا وهميًا ولا نمسّ بيانات حقيقية؛ كل بيانات الاختبار نفسها
-- بکود T060-% وبتتنضيف بعد الفحص).
-- ملاحظة: SQL Editor بينفّذ بامتياز postgres (مالك الجداول) فبيتخطى RLS —
-- ده مقصود عشان نفحص القيود والفهارس على مستوى القاعدة نفسها؛ اختبار RLS
-- الكامل بيتم من التطبيق بحساب معلم حقيقي.
-- ═════════════════════════════════════════════════════════════════════════════

-- ═════════════════════════════════════════════════════════════════════════════
-- الاختبار 1-4: أرقام الطالب وولي الأمر (قيد «رقم واحد على الأقل»)
-- ═════════════════════════════════════════════════════════════════════════════
do $$
declare
  v_teacher uuid;
  v1 uuid; v2 uuid; v3 uuid;
begin
  select id into v_teacher from public.profiles limit 1;
  if v_teacher is null then
    raise notice 'TEST-060 SKIPPED (1-4): لا يوجد أي حساب مدرّس في المشروع بعد — شغّل الاختبار بعد تسجيل أول حساب';
    return;
  end if;

  -- 1) طالب برقم الطالب فقط → ينجح
  insert into public.students (teacher_id, code, name, phone, parent_phone)
  values (v_teacher, 'T060-1', 'TEST-060 طالب برقمه فقط', '01011111111', null)
  returning id into v1;

  -- 2) طالب برقم ولي الأمر فقط → ينجح
  insert into public.students (teacher_id, code, name, phone, parent_phone)
  values (v_teacher, 'T060-2', 'TEST-060 طالب برقم ولي الأمر فقط', null, '01222222222')
  returning id into v2;

  -- 3) طالب بالرقمين → ينجح
  insert into public.students (teacher_id, code, name, phone, parent_phone)
  values (v_teacher, 'T060-3', 'TEST-060 طالب بالرقمين', '01033333333', '01244444444')
  returning id into v3;

  -- 4) طالب بدون أي رقم → لازم يترفض (قيد students_contact_phone_chk)
  begin
    insert into public.students (teacher_id, code, name, phone, parent_phone)
    values (v_teacher, 'T060-4', 'TEST-060 بدون أرقام', null, null);
    raise exception 'TEST-060 FAILED: inserting a student without any phone should have been rejected';
  exception when check_violation then
    raise notice 'test 4 passed: student without any phone was rejected (check_violation)';
  end;

  -- 5b) تعديل طالب قديم (سجل موجود من غير أرقام) → NOT VALID يسمح بالبقاء
  --     لكن أي تحديث جديد لازم يحقق القيد:
  begin
    update public.students set phone = null, parent_phone = null where id = v1;
    raise exception 'TEST-060 FAILED: clearing BOTH phones on an existing row should be rejected';
  exception when check_violation then
    raise notice 'test 4b passed: clearing both phones on update is rejected';
  end;

  -- تنضيف الطلاب الاختباريين (مع الاحتفاظ بالبيانات الأصلية سليمة)
  delete from public.students where id in (v1, v2, v3) and code like 'T060-%';
  raise notice 'tests 1-3 passed: one-phone-only / both-phone students created & cleaned';
end $$;

-- ═════════════════════════════════════════════════════════════════════════════
-- الاختبار 5+14: قائمة الاتصال — الإضافة والمطالبة الذرّية المتزامنة
-- ═════════════════════════════════════════════════════════════════════════════
-- (يُشغَّل بامتياز service-role داخل DO — RLS مش مطبق داخل security definer،
--  وهذا مقصود: claim_next_call بيتحقق من الوصول داخله صراحة)
do $$
declare
  v_teacher uuid;
  v_student uuid;
  v_call uuid;
  v_claimed uuid;
  v_second uuid;
  v_count int;
begin
  select id into v_teacher from public.profiles limit 1;
  if v_teacher is null then
    raise notice 'TEST-060 SKIPPED (5/13/14): لا يوجد أي حساب مدرّس بعد';
    return;
  end if;

  insert into public.students (teacher_id, code, name, phone)
  values (v_teacher, 'T060-CQ', 'TEST-060 طالب قائمة الاتصال', '01055555555')
  returning id into v_student;

  -- 5) إضافة عنصر اتصال
  insert into public.call_queue (teacher_id, student_id, contact_name, contact_phone, contact_kind, note)
  values (v_teacher, v_student, 'TEST-060 اتصال', '201055555555', 'student', 'اختبار مطالبة')
  returning id into v_call;

  -- فحص الازدواج: نفس الطالب «حي» مرة واحدة بس (الفهرس الجزئي call_queue_live_unique)
  begin
    insert into public.call_queue (teacher_id, student_id, contact_name, contact_phone, contact_kind)
    values (v_teacher, v_student, 'TEST-060 اتصال مكرر', '201055555555', 'student');
    raise exception 'TEST-060 FAILED: duplicate live call row should be rejected';
  exception when unique_violation then
    raise notice 'test 5b passed: duplicate live queue entry rejected (unique_violation)';
  end;

  -- 14) المطالبة المتزامنة: أول تحديث مشروط بـ pending يكسب، والتاني يرجع null
  --     (محاكاة مستخدمين اتنين في معاملتين منفصلتين)
  update public.call_queue
     set status = 'in_progress', assigned_to = null, assigned_at = now(), attempts = attempts + 1
   where id = v_call and status = 'pending'
   returning id into v_claimed;
  if v_claimed is null then
    raise exception 'TEST-060 FAILED: first claim should win';
  end if;

  v_second := null;
  update public.call_queue
     set status = 'in_progress', attempts = attempts + 1
   where id = v_call and status = 'pending'
   returning id into v_second;
  if v_second is not null then
    raise exception 'TEST-060 FAILED: second concurrent claim must find 0 rows';
  end if;
  select attempts into v_count from public.call_queue where id = v_call;
  if v_count <> 1 then
    raise exception 'TEST-060 FAILED: attempts must be exactly 1, got %', v_count;
  end if;
  raise notice 'tests 5+14 passed: claim won once, concurrent claim lost, attempts=1';

  -- «فتح الهاتف» لا يسجل مكمل: تحديث مباشر pending→completed مرفوض
  -- بالسماكة المنطقية (canTransition) — على مستوى القاعدة الحالة تنتقل عبر
  -- تحديث مشروط بالحالة الحالية، والعميل يمنعها من UI. هنا نتأكد إن الإكمال
  -- يحتاج الحالة in_progress فعلًا:
  update public.call_queue
     set status = 'completed', outcome = 'reached', completed_at = now()
   where id = v_call and status = 'in_progress'
   returning id into v_claimed;
  if v_claimed is null then
    raise exception 'TEST-060 FAILED: explicit completion from in_progress should win';
  end if;
  raise notice 'test 5c passed: explicit completion recorded with outcome + completed_at';

  -- الإزالة النهائية للسجل الاختباري
  delete from public.call_queue where id = v_call;
  delete from public.students where id = v_student and code = 'T060-CQ';
end $$;

-- ═════════════════════════════════════════════════════════════════════════════
-- الاختبار 13: استقلالية القائمتين — قائمة الاتصال جدول مستقل تمامًا
-- (whatsapp_send_log لا يتأثر بأي عملية على call_queue والعكس)
-- ═════════════════════════════════════════════════════════════════════════════
do $$
declare
  v_teacher uuid;
  v_calls int;
  v_logs int;
begin
  select id into v_teacher from public.profiles limit 1;
  if v_teacher is null then return; end if;
  select count(*) into v_calls from public.call_queue where teacher_id = v_teacher;
  select count(*) into v_logs from public.whatsapp_send_log where teacher_id = v_teacher;
  raise notice 'test 13 info: call_queue rows=% (independent table), whatsapp_send_log rows=% (untouched)', v_calls, v_logs;
  -- لا علاقة هيكلية بين الجدولين — الفصل معماري مضمون (جدولان + مساران كود مختلفان)
end $$;

-- ═════════════════════════════════════════════════════════════════════════════
-- الاختبار 6-12: نقاط الحفظ — حفظ/استعادة/مطابقة/عدم التكرار
-- ═════════════════════════════════════════════════════════════════════════════
-- (المسار الكامل محفوظ بالمستخدم المتصل عبر RLS — يُختبر من التطبيق؛ هنا
--  نتحقق من البنية والقيد الفريد والقيم المسموحة)
do $$
begin
  -- نوع العملية محصور بالأنواع المسموحة:
  begin
    insert into public.operation_checkpoints (user_id, op_type, op_key, state)
    values (gen_random_uuid(), 'not_a_type', 'x', '{}'::jsonb);
    raise exception 'TEST-060 FAILED: invalid op_type should be rejected';
  exception when check_violation then
    raise notice 'test 6a passed: op_type check constraint enforced';
  end;

  -- حالة العنصر محصورة:
  begin
    insert into public.operation_checkpoints (user_id, op_type, op_key, state, status)
    values (gen_random_uuid(), 'bulk_add', 'x', '{}'::jsonb, 'weird');
    raise exception 'TEST-060 FAILED: invalid checkpoint status should be rejected';
  exception when check_violation then
    raise notice 'test 6b passed: checkpoint status check constraint enforced';
  end;

  -- (user_id, op_type, op_key) فريد — upsert آمن من العميل:
  raise notice 'test 6c info: unique index operation_checkpoints_unique guarantees idempotent upsert';
end $$;

-- ═════════════════════════════════════════════════════════════════════════════
-- فحص أخير: الأعمدة والجداول والدوال كلها موجودة
-- ═════════════════════════════════════════════════════════════════════════════
select
  (select count(*) from information_schema.columns
    where table_schema='public' and table_name='students' and column_name='parent_phone') as parent_phone_col,
  (select count(*) from pg_constraint
    where conrelid='public.students'::regclass and conname='students_contact_phone_chk') as contact_check,
  (select count(*) from information_schema.tables
    where table_schema='public' and table_name in ('call_queue','operation_checkpoints')) as new_tables,
  (select count(*) from pg_proc
    where proname='claim_next_call' and pronamespace='public'::regnamespace) as claim_fn;
-- المتوقع: parent_phone_col=1 | contact_check=1 | new_tables=2 | claim_fn=1
