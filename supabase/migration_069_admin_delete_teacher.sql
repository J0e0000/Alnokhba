-- ============================================================================
-- نظام النخبة — Migration 069: حذف مدرّس نهائيًا من لوحة الأدمن
-- ============================================================================
-- admin_delete_teacher(p_teacher_id uuid) بتمسح حساب المدرّس من auth.users —
-- والـ FK cascade (auth.users → profiles → كل جداول المدرس) بينظّف الطلاب
-- والمجموعات والحصص والحضور والواجبات والامتحانات وكل بياناته في خطوة واحدة.
-- سجل النشاط (admin_activity_log) بيفضل محفوظ بعد الحذف: target_teacher_id
-- بيتحوّل لـ null تلقائيًا (on delete set null) والاسم والإيميل محفوظين جوه
-- عمود details.
-- شغّلها في Supabase → SQL Editor → Run، أو بسكريبت الـ management API.
-- ============================================================================

-- 1) سجل النشاط يعيش بعد حذف المدرّس: نتسمح بـ null ونحول الـ FK لـ set null
--    (كان NOT NULL + cascade — فحذف المدرّس كان هيمسح تاريخ الauditing بتاعه)
alter table admin_activity_log alter column target_teacher_id drop not null;
alter table admin_activity_log drop constraint admin_activity_log_target_teacher_id_fkey;
alter table admin_activity_log add constraint admin_activity_log_target_teacher_id_fkey
  foreign key (target_teacher_id) references profiles(id) on delete set null;

-- 2) دالة الحذف (نفس نمط admin_teacher_stats: security definer + is_admin_user)
create or replace function admin_delete_teacher(p_teacher_id uuid)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_email text;
  v_name text;
  v_is_admin boolean;
  v_stats jsonb;
  v_auth_removed boolean := false;
begin
  if not is_admin_user() then
    raise exception 'not authorized';
  end if;

  if p_teacher_id is null or p_teacher_id = auth.uid() then
    raise exception 'لا يمكنك حذف حسابك الشخصي';
  end if;

  select email, full_name, is_admin into v_email, v_name, v_is_admin
  from profiles where id = p_teacher_id;
  if v_email is null and v_name is null then
    raise exception 'الحساب غير موجود';
  end if;
  if v_is_admin then
    raise exception 'حسابات الأدمن لا تُحذف من هنا';
  end if;

  -- أرقام التوثيق قبل المسح (بتظهر في رسالة التأكيد وسجل النشاط)
  select jsonb_build_object(
    'students', (select count(*) from students where teacher_id = p_teacher_id),
    'groups',   (select count(*) from groups   where teacher_id = p_teacher_id),
    'sessions', (select count(*) from session_logs where teacher_id = p_teacher_id)
  ) into v_stats;

  -- سجل النشاط قبل الحذف: target لسه موجود هنا، وبعد المسح بيبقى null تلقائيًا
  -- والتفاصيل (الاسم والإيميل) جوه عمود details فالتاريخ ما بيضيعش.
  insert into admin_activity_log (admin_id, target_teacher_id, action, details)
  values (
    auth.uid(),
    p_teacher_id,
    'delete',
    'حذف نهائي للحساب: ' || coalesce(v_name, '—') || ' (' || coalesce(v_email, '—') || ')'
  );

  -- الحذف الكامل: auth.users → cascade → profiles → cascade → كل بيانات المدرس
  begin
    delete from auth.users where id = p_teacher_id;
    v_auth_removed := true;
  exception when others then
    v_auth_removed := false;
  end;

  if not v_auth_removed then
    -- مسار احتياطي (بيشتغل بس لو صلاحيات auth ممنوعة على postgres): مسح
    -- البروفايل — الـ cascade بينضّف البيانات كلها. لو ده كمان فشل الـ
    -- exception بيرجّع الترانزاكشن كلها بالكامل (حتى سجل النشاط).
    delete from profiles where id = p_teacher_id;
  end if;

  return jsonb_build_object('ok', true, 'auth_removed', v_auth_removed, 'stats', v_stats);
end;
$$;

grant execute on function admin_delete_teacher(uuid) to authenticated;
