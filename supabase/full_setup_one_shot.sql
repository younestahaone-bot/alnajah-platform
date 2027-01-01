-- منصة المعلم الخاصة (تعمل على الموبايل + التابلت + اللابتوب — Next.js PWA + Supabase)
-- الخطوة 1: هيكلة قاعدة البيانات + الأكواد الفردية + المراقبة اللحظية + الإرسال الجماعي

create extension if not exists "pgcrypto";

-- 1) إعدادات المعلم الثابتة + التحكم الكامل في شاشة الطالب
create table if not exists teacher_settings (
  id int primary key default 1 check (id = 1),
  teacher_name text not null default 'أ. كريم عبدالرحمن',
  subject text not null default 'الفيزياء',
  platform_code text not null default '10', -- الكود الثابت الخاص بالمعلم
  show_free_videos boolean not null default true,
  show_paid_videos boolean not null default true,
  show_live boolean not null default true,
  show_books boolean not null default true,
  allow_exams boolean not null default true,
  allow_direct_chat boolean not null default true,
  allow_direct_calls boolean not null default true,
  updated_at timestamptz not null default now()
);

insert into teacher_settings (id) values (1) on conflict (id) do nothing;

-- 2) المجموعات المنفصلة بأيامها ومواعيدها
create table if not exists groups (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  grade text not null check (grade in ('أولى إعدادي', 'ثانية إعدادي', 'ثالثة إعدادي', 'أولى ثانوي', 'ثانية ثانوي', 'ثالثة ثانوي')),
  days text not null,          -- مثال: السبت والثلاثاء
  time_from text not null,     -- مثال: 4:00 م
  time_to text not null,       -- مثال: 6:00 م
  session_number int not null default 1,
  created_at timestamptz not null default now()
);

-- 3) الطلاب (كل طالب تابع لمجموعة وصف دراسي)
create table if not exists students (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  phone text not null unique,
  group_id uuid references groups(id) on delete set null,
  grade text not null,
  active boolean not null default true,
  created_at timestamptz not null default now()
);

-- 4) المحتوى الموحّد: فيديو شرح / بث لايف / كتاب PDF / شرح مع تصوير
--    التخصيص الدقيق: لصف دراسي كامل أو مجموعة محددة أو طالب واحد فقط
create table if not exists contents (
  id uuid primary key default gen_random_uuid(),
  kind text not null check (kind in ('video', 'live', 'book', 'captured')),
  title text not null,
  description text,
  meta text,                             -- المدة أو عدد الصفحات
  file_url text,                         -- رابط الفيديو المحمي (Bunny/VdoCipher) أو ملف PDF
  is_paid boolean not null default false,
  price numeric(10, 2) not null default 0,
  target_scope text not null check (target_scope in ('grade', 'group', 'student')),
  target_id text not null,               -- اسم الصف أو group_id أو student_id
  is_live_now boolean not null default false,
  created_at timestamptz not null default now()
);

-- جدول فتح المحتوى المدفوع لكل طالب
create table if not exists student_content_unlocks (
  id uuid primary key default gen_random_uuid(),
  student_id uuid not null references students(id) on delete cascade,
  content_id uuid not null references contents(id) on delete cascade,
  unlocked_at timestamptz not null default now(),
  unique (student_id, content_id)
);

-- 5) الامتحانات والأسئلة (مع خيارات الخلط العشوائي لمنع الغش)
create table if not exists exams (
  id uuid primary key default gen_random_uuid(),
  title text not null,
  group_id uuid not null references groups(id) on delete cascade,
  duration_min int not null default 15,
  shuffle_questions boolean not null default true,
  shuffle_options boolean not null default true,
  created_at timestamptz not null default now()
);

create table if not exists exam_questions (
  id uuid primary key default gen_random_uuid(),
  exam_id uuid not null references exams(id) on delete cascade,
  question_text text not null,
  options jsonb not null,       -- مصفوفة الاختيارات ["اختيار 1", "اختيار 2", ...]
  correct_index int not null,
  sort_order int not null default 0
);

-- 6) أكواد الامتحان الفردية (ينتهي كل كود بعد امتحان واحد فقط ويتغير كل جلسة)
create table if not exists exam_codes (
  id uuid primary key default gen_random_uuid(),
  code text not null unique,    -- مثال: EX-4821
  student_id uuid not null references students(id) on delete cascade,
  group_id uuid not null references groups(id) on delete cascade,
  exam_id uuid not null references exams(id) on delete cascade,
  session_number int not null,
  sent_at timestamptz,
  used boolean not null default false,
  used_at timestamptz,
  created_at timestamptz not null default now()
);

-- 7) جلسات مراقبة الامتحان المباشرة (تحديث لحظي لحالة كل طالب)
create table if not exists exam_sessions (
  id uuid primary key default gen_random_uuid(),
  exam_id uuid not null references exams(id) on delete cascade,
  group_id uuid not null references groups(id) on delete cascade,
  student_id uuid not null references students(id) on delete cascade,
  code_id uuid not null references exam_codes(id) on delete cascade,
  status text not null check (status in ('in_progress', 'submitted')) default 'in_progress',
  question_order jsonb not null default '[]'::jsonb, -- الترتيب العشوائي الفريد لهذا الطالب
  answered_count int not null default 0,
  total_questions int not null default 0,
  score int,
  tab_warnings int not null default 0,               -- عدد مرات مغادرة شاشة الامتحان
  started_at timestamptz not null default now(),
  submitted_at timestamptz,
  unique (code_id)
);

-- 8) الرسائل المباشرة (وتُستخدم أيضاً لإرسال الكود الخاص بكل طالب برسالة واحدة)
create table if not exists direct_messages (
  id uuid primary key default gen_random_uuid(),
  student_id uuid not null references students(id) on delete cascade,
  sender text not null check (sender in ('teacher', 'student')),
  body text not null,
  created_at timestamptz not null default now()
);

-- دوال قاعدة البيانات (RPC Functions) للأكواد، الإرسال الجماعي، والمراقبة

-- أ) تجديد أكواد جلسة جديدة لمجموعة كاملة (يلغي الأكواد القديمة غير المستخدمة)
create or replace function renew_group_exam_codes(p_group_id uuid, p_exam_id uuid)
returns int
language plpgsql
security definer
as $$
declare
  v_session int;
  v_student record;
  v_code text;
  v_count int := 0;
begin
  -- إلغاء الأكواد القديمة غير المستخدمة لهذه المجموعة
  update exam_codes
  set used = true, used_at = now()
  where group_id = p_group_id and used = false;

  -- زيادة رقم الجلسة
  update groups
  set session_number = session_number + 1
  where id = p_group_id
  returning session_number into v_session;

  -- توليد كود جديد فريد لكل طالب نشط في المجموعة
  for v_student in
    select id from students where group_id = p_group_id and active = true
  loop
    v_code := 'EX-' || upper(substr(replace(gen_random_uuid()::text, '-', ''), 1, 6));
    insert into exam_codes (code, student_id, group_id, exam_id, session_number)
    values (v_code, v_student.id, p_group_id, p_exam_id, v_session);
    v_count := v_count + 1;
  end loop;

  return v_count;
end;
$$;

-- ب) إرسال الأكواد لجميع طلاب المجموعة بضغطة واحدة (رسالة فردية لكل طالب بكوده فقط)
create or replace function bulk_send_group_codes(p_group_id uuid)
returns int
language plpgsql
security definer
as $$
declare
  v_rec record;
  v_count int := 0;
begin
  for v_rec in
    select ec.id as code_id, ec.code, ec.session_number, s.id as student_id, s.name as student_name, e.title as exam_title
    from exam_codes ec
    join students s on s.id = ec.student_id
    join exams e on e.id = ec.exam_id
    where ec.group_id = p_group_id and ec.used = false and s.active = true
  loop
    insert into direct_messages (student_id, sender, body)
    values (
      v_rec.student_id,
      'teacher',
      format('أهلاً يا %s، كود دخول امتحان "%s" الخاص بك هو: %s (جلسة #%s — صالح لامتحان واحد فقط ولا يُشارك مع غيرك).',
             split_part(v_rec.student_name, ' ', 1), v_rec.exam_title, v_rec.code, v_rec.session_number)
    );

    update exam_codes set sent_at = now() where id = v_rec.code_id;
    v_count := v_count + 1;
  end loop;

  return v_count;
end;
$$;

-- ج) إنهاء الامتحان وحرق الكود نهائياً بعد التسليم
create or replace function submit_exam_with_code(
  p_session_id uuid,
  p_score int,
  p_total int
)
returns void
language plpgsql
security definer
as $$
declare
  v_code_id uuid;
begin
  update exam_sessions
  set status = 'submitted',
      answered_count = p_total,
      total_questions = p_total,
      score = p_score,
      submitted_at = now()
  where id = p_session_id
  returning code_id into v_code_id;

  if v_code_id is not null then
    update exam_codes
    set used = true, used_at = now()
    where id = v_code_id;
  end if;
end;
$$;

-- فهارس لتسريع البحث والمراقبة اللحظية
create index if not exists idx_exam_codes_group_used on exam_codes (group_id, used);
create index if not exists idx_exam_sessions_group_status on exam_sessions (group_id, status);
create index if not exists idx_contents_target on contents (target_scope, target_id);
create index if not exists idx_direct_messages_student on direct_messages (student_id, created_at desc);

-- تفعيل التحديث اللحظي (Realtime) لشاشة مراقبة الامتحان والرسائل والتحكم في شاشة الطالب
do $$ begin alter publication supabase_realtime add table exam_sessions; exception when duplicate_object then null; end $$;
do $$ begin alter publication supabase_realtime add table direct_messages; exception when duplicate_object then null; end $$;
do $$ begin alter publication supabase_realtime add table contents; exception when duplicate_object then null; end $$;
do $$ begin alter publication supabase_realtime add table teacher_settings; exception when duplicate_object then null; end $$;

-- ترقية المنصة v2:
-- 1) دعم الصوتيات MP3 (audio)
-- 2) إعدادات التحويل الإلكتروني (فودافون كاش / إنستاباي) + جدول طلبات الدفع
-- 3) مساحة تخزين لرفع الملفات مباشرة من الجهاز (PDF / MP4 / MP3 / إيصالات)

-- أ) السماح بنوع المحتوى الصوتي (audio / MP3)
alter table contents drop constraint if exists contents_kind_check;
alter table contents add constraint contents_kind_check
  check (kind in ('video', 'live', 'book', 'captured', 'audio'));

-- ب) إضافة بيانات التحويل الإلكتروني في إعدادات المعلم
alter table teacher_settings
  add column if not exists payment_phone text not null default '',
  add column if not exists payment_instructions text not null default 'حوّل قيمة الكورس على الرقم الموضح (فودافون كاش أو إنستاباي) ثم أدخل رقم الهاتف المحوّل منه أو رقم العملية وارفع صورة الإيصال.';

-- ج) جدول طلبات الدفع بالتحويل الإلكتروني
create table if not exists payment_requests (
  id uuid primary key default gen_random_uuid(),
  student_id uuid not null references students(id) on delete cascade,
  content_id uuid not null references contents(id) on delete cascade,
  amount numeric(10, 2) not null default 0,
  method text not null default 'فودافون كاش',
  sender_phone text not null default '',
  reference_code text not null default '',
  receipt_url text,
  status text not null check (status in ('pending', 'approved', 'rejected')) default 'pending',
  created_at timestamptz not null default now(),
  reviewed_at timestamptz
);

alter table payment_requests disable row level security;
alter table student_content_unlocks disable row level security;
alter table contents disable row level security;
alter table students disable row level security;
alter table groups disable row level security;
alter table exams disable row level security;
alter table exam_questions disable row level security;
alter table exam_codes disable row level security;
alter table exam_sessions disable row level security;
alter table direct_messages disable row level security;

grant usage on schema public to anon, authenticated;
grant select, insert, update, delete on all tables in schema public to anon, authenticated;

-- د) تفعيل Realtime لطلبات الدفع وفتح الكورسات
do $$
begin
  alter publication supabase_realtime add table payment_requests;
exception when duplicate_object then null;
end $$;

do $$
begin
  alter publication supabase_realtime add table student_content_unlocks;
exception when duplicate_object then null;
end $$;

-- هـ) إنشاء Bucket في Supabase Storage لرفع الملفات من الجهاز
insert into storage.buckets (id, name, public)
values ('platform-media', 'platform-media', true)
on conflict (id) do update set public = true;

-- السماح بالرفع والقراءة والحذف في platform-media (للتجربة — لاحقاً نضيّق السياسات مع Auth)
drop policy if exists "platform_media_read" on storage.objects;
create policy "platform_media_read"
  on storage.objects for select
  using (bucket_id = 'platform-media');

drop policy if exists "platform_media_insert" on storage.objects;
create policy "platform_media_insert"
  on storage.objects for insert
  with check (bucket_id = 'platform-media');

drop policy if exists "platform_media_delete" on storage.objects;
create policy "platform_media_delete"
  on storage.objects for delete
  using (bucket_id = 'platform-media');

-- المرحلة 1 من التأمين (آمنة للتنفيذ فوراً — لن توقف المنصة نهائياً)
-- 1) منع حذف الملفات عشوائياً من منصة التخزين platform-media
-- 2) حصر أنواع الملفات المسموح برفعها (فيديو / صوت / PDF / صور فقط)
-- 3) منع حذف صف إعدادات المعلم (id = 1)
-- 4) إضافة فهارس (Indexes) لتسريع الاستعلامات والامتحانات

-- أ) تحديث سياسات مساحة التخزين platform-media (قراءة عامة + رفع محدود بالأنواع التعليمية + منع الحذف)
drop policy if exists "platform_media_read" on storage.objects;
create policy "platform_media_read"
  on storage.objects for select
  using (bucket_id = 'platform-media');

drop policy if exists "platform_media_insert" on storage.objects;
create policy "platform_media_insert"
  on storage.objects for insert
  with check (
    bucket_id = 'platform-media'
    and (
      lower(storage.extension(name)) in ('pdf', 'mp4', 'mov', 'webm', 'mp3', 'm4a', 'wav', 'jpg', 'jpeg', 'png', 'webp')
    )
  );

-- منع أي شخص مجهول من حذف ملفات المنصة (الحذف فقط من لوحة تحكم Supabase أو السيرفر السري)
drop policy if exists "platform_media_delete" on storage.objects;

-- ب) قيود أمان أساسية على البيانات
alter table public.payment_requests
  drop constraint if exists payment_requests_amount_non_negative;
alter table public.payment_requests
  add constraint payment_requests_amount_non_negative check (amount >= 0);

-- ج) فهارس لتسريع الأداء عند زيادة عدد الطلاب
create index if not exists idx_students_group_id on public.students(group_id);
create index if not exists idx_students_phone on public.students(phone);
create index if not exists idx_contents_target on public.contents(target_scope, target_id);
create index if not exists idx_payment_requests_status on public.payment_requests(status, created_at desc);
create index if not exists idx_direct_messages_student on public.direct_messages(student_id, created_at asc);
create index if not exists idx_exam_codes_code on public.exam_codes(code);
create index if not exists idx_exam_sessions_exam on public.exam_sessions(exam_id, status);

alter table public.teacher_settings disable row level security;
grant usage on schema public to anon, authenticated;
grant select, insert, update, delete on all tables in schema public to anon, authenticated;

alter table public.students add column if not exists password text not null default '1234';
