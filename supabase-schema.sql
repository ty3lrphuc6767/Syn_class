-- NovaLearn / Supabase schema
-- Chạy TOÀN BỘ file này một lần trong Supabase Dashboard → SQL Editor → New query.
-- Không có mật khẩu người dùng trong public.profiles; mật khẩu do Supabase Auth quản lý.

create extension if not exists pgcrypto;

create table if not exists public.profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  username text not null unique,
  full_name text not null default 'Người dùng NovaLearn',
  role text not null default 'student' check (role in ('admin', 'teacher', 'student')),
  class_name text,
  teacher_code text unique,
  subject text,
  classes text[] not null default '{}',
  created_at timestamptz not null default now(),
  constraint profile_teacher_code_role check (teacher_code is null or role = 'teacher')
);

create table if not exists public.schedules (
  id uuid primary key default gen_random_uuid(),
  day smallint not null check (day between 1 and 6),
  period smallint not null check (period between 1 and 8),
  start_time time not null,
  end_time time not null,
  subject text not null,
  teacher_id uuid not null references public.profiles(id) on delete cascade,
  teacher_name text not null,
  class_name text not null,
  room text not null default '',
  note text not null default '',
  created_at timestamptz not null default now(),
  constraint schedule_time_order check (end_time > start_time)
);
create unique index if not exists schedules_class_day_period_unique
  on public.schedules(class_name, day, period);

create table if not exists public.assignments (
  id uuid primary key default gen_random_uuid(),
  title text not null,
  subject text not null,
  teacher_id uuid not null references public.profiles(id) on delete cascade,
  teacher_name text not null,
  class_name text not null,
  description text not null default '',
  due_at timestamptz not null,
  max_score numeric(6,2) not null default 10 check (max_score > 0 and max_score <= 100),
  created_at timestamptz not null default now()
);

create table if not exists public.submissions (
  id uuid primary key default gen_random_uuid(),
  assignment_id uuid not null references public.assignments(id) on delete cascade,
  student_id uuid not null references public.profiles(id) on delete cascade,
  student_name text not null,
  answer text not null default '',
  attachment_path text,
  attachment_name text,
  submitted_at timestamptz not null default now(),
  score numeric(6,2),
  feedback text not null default '',
  graded_at timestamptz,
  created_at timestamptz not null default now(),
  unique (assignment_id, student_id),
  constraint submission_score_nonnegative check (score is null or score >= 0)
);

-- Helpers dùng SECURITY DEFINER để chính sách RLS không bị đệ quy khi đọc profiles.
create or replace function public.novalearn_my_role()
returns text language sql stable security definer set search_path = public
as $$ select role from public.profiles where id = auth.uid() $$;

create or replace function public.novalearn_my_class()
returns text language sql stable security definer set search_path = public
as $$ select class_name from public.profiles where id = auth.uid() $$;

create or replace function public.novalearn_my_classes()
returns text[] language sql stable security definer set search_path = public
as $$ select coalesce(classes, '{}') from public.profiles where id = auth.uid() $$;

-- Mã giáo viên được xác minh server-side cho từng session, không chỉ ở giao diện.
create table if not exists public.teacher_verified_sessions (
  session_id uuid primary key,
  user_id uuid not null references public.profiles(id) on delete cascade,
  verified_at timestamptz not null default now(),
  expires_at timestamptz not null
);
alter table public.teacher_verified_sessions enable row level security;
revoke all on public.teacher_verified_sessions from anon, authenticated;
grant all on public.teacher_verified_sessions to service_role;

create or replace function public.novalearn_teacher_session_verified()
returns boolean language sql stable security definer set search_path = public
as $$
  select exists (
    select 1 from public.teacher_verified_sessions s
    where s.user_id = auth.uid()
      and s.session_id = nullif(auth.jwt()->>'session_id', '')::uuid
      and s.expires_at > now()
  )
$$;

create or replace function public.clear_teacher_verification()
returns void language plpgsql security definer set search_path = public
as $$
begin
  delete from public.teacher_verified_sessions
  where user_id = auth.uid()
    and session_id = nullif(auth.jwt()->>'session_id', '')::uuid;
end;
$$;
revoke all on function public.clear_teacher_verification() from public;
grant execute on function public.clear_teacher_verification() to authenticated;

-- Tạo hồ sơ an toàn khi có user Auth mới. Vai trò mặc định LUÔN là student;
-- Edge Function quản trị mới được phép nâng thành teacher/admin.
create or replace function public.novalearn_handle_new_user()
returns trigger language plpgsql security definer set search_path = public
as $$
begin
  insert into public.profiles (id, username, full_name, role, class_name)
  values (
    new.id,
    lower(coalesce(nullif(new.raw_user_meta_data->>'username', ''), split_part(coalesce(new.email, ''), '@', 1))),
    coalesce(nullif(new.raw_user_meta_data->>'full_name', ''), split_part(coalesce(new.email, 'Người dùng NovaLearn'), '@', 1)),
    'student',
    nullif(new.raw_user_meta_data->>'class_name', '')
  )
  on conflict (id) do nothing;
  return new;
end;
$$;

drop trigger if exists novalearn_on_auth_user_created on auth.users;
create trigger novalearn_on_auth_user_created
after insert on auth.users
for each row execute procedure public.novalearn_handle_new_user();

alter table public.profiles enable row level security;
alter table public.schedules enable row level security;
alter table public.assignments enable row level security;
alter table public.submissions enable row level security;

drop policy if exists "profiles_read_scoped" on public.profiles;
create policy "profiles_read_scoped" on public.profiles for select to authenticated
using (
  id = auth.uid()
  or public.novalearn_my_role() = 'admin'
  or (
    public.novalearn_my_role() = 'teacher'
    and public.novalearn_teacher_session_verified()
    and role = 'student'
    and class_name = any(public.novalearn_my_classes())
  )
);
drop policy if exists "profiles_admin_update" on public.profiles;
create policy "profiles_admin_update" on public.profiles for update to authenticated
using (public.novalearn_my_role() = 'admin')
with check (public.novalearn_my_role() = 'admin');

-- Thời khóa biểu
 drop policy if exists "schedules_read_scoped" on public.schedules;
create policy "schedules_read_scoped" on public.schedules for select to authenticated
using (
  public.novalearn_my_role() = 'admin'
  or (public.novalearn_my_role() = 'teacher' and public.novalearn_teacher_session_verified() and (teacher_id = auth.uid() or class_name = any(public.novalearn_my_classes())))
  or (public.novalearn_my_role() = 'student' and class_name = public.novalearn_my_class())
);
drop policy if exists "schedules_insert_scoped" on public.schedules;
create policy "schedules_insert_scoped" on public.schedules for insert to authenticated
with check (
  public.novalearn_my_role() = 'admin'
  or (public.novalearn_my_role() = 'teacher' and public.novalearn_teacher_session_verified() and teacher_id = auth.uid() and class_name = any(public.novalearn_my_classes()))
);
drop policy if exists "schedules_update_scoped" on public.schedules;
create policy "schedules_update_scoped" on public.schedules for update to authenticated
using (
  public.novalearn_my_role() = 'admin'
  or (public.novalearn_my_role() = 'teacher' and public.novalearn_teacher_session_verified() and teacher_id = auth.uid() and class_name = any(public.novalearn_my_classes()))
)
with check (
  public.novalearn_my_role() = 'admin'
  or (public.novalearn_my_role() = 'teacher' and public.novalearn_teacher_session_verified() and teacher_id = auth.uid() and class_name = any(public.novalearn_my_classes()))
);
drop policy if exists "schedules_delete_scoped" on public.schedules;
create policy "schedules_delete_scoped" on public.schedules for delete to authenticated
using (
  public.novalearn_my_role() = 'admin'
  or (public.novalearn_my_role() = 'teacher' and public.novalearn_teacher_session_verified() and teacher_id = auth.uid() and class_name = any(public.novalearn_my_classes()))
);

-- Bài tập
 drop policy if exists "assignments_read_scoped" on public.assignments;
create policy "assignments_read_scoped" on public.assignments for select to authenticated
using (
  public.novalearn_my_role() = 'admin'
  or (public.novalearn_my_role() = 'teacher' and public.novalearn_teacher_session_verified() and teacher_id = auth.uid())
  or (public.novalearn_my_role() = 'student' and class_name = public.novalearn_my_class())
);
drop policy if exists "assignments_insert_scoped" on public.assignments;
create policy "assignments_insert_scoped" on public.assignments for insert to authenticated
with check (
  public.novalearn_my_role() = 'admin'
  or (public.novalearn_my_role() = 'teacher' and public.novalearn_teacher_session_verified() and teacher_id = auth.uid() and class_name = any(public.novalearn_my_classes()))
);
drop policy if exists "assignments_update_scoped" on public.assignments;
create policy "assignments_update_scoped" on public.assignments for update to authenticated
using (
  public.novalearn_my_role() = 'admin'
  or (public.novalearn_my_role() = 'teacher' and public.novalearn_teacher_session_verified() and teacher_id = auth.uid() and class_name = any(public.novalearn_my_classes()))
)
with check (
  public.novalearn_my_role() = 'admin'
  or (public.novalearn_my_role() = 'teacher' and public.novalearn_teacher_session_verified() and teacher_id = auth.uid() and class_name = any(public.novalearn_my_classes()))
);
drop policy if exists "assignments_delete_scoped" on public.assignments;
create policy "assignments_delete_scoped" on public.assignments for delete to authenticated
using (
  public.novalearn_my_role() = 'admin'
  or (public.novalearn_my_role() = 'teacher' and public.novalearn_teacher_session_verified() and teacher_id = auth.uid() and class_name = any(public.novalearn_my_classes()))
);

-- Bài nộp: chỉ đọc theo vai trò; ghi/nộp và chấm thông qua RPC đã kiểm tra quyền.
drop policy if exists "submissions_read_scoped" on public.submissions;
create policy "submissions_read_scoped" on public.submissions for select to authenticated
using (
  public.novalearn_my_role() = 'admin'
  or student_id = auth.uid()
  or exists (
    select 1 from public.assignments a
    where a.id = submissions.assignment_id and a.teacher_id = auth.uid()
      and public.novalearn_my_role() = 'teacher'
      and public.novalearn_teacher_session_verified()
  )
);

revoke insert, update, delete on public.submissions from authenticated;
grant select on public.profiles, public.schedules, public.assignments, public.submissions to authenticated;
grant update on public.profiles to authenticated;
grant insert, update, delete on public.schedules, public.assignments to authenticated;

create or replace function public.submit_assignment(
  p_assignment_id uuid,
  p_answer text,
  p_attachment_path text default null,
  p_attachment_name text default null
)
returns void language plpgsql security definer set search_path = public
as $$
declare
  v_profile public.profiles%rowtype;
  v_assignment public.assignments%rowtype;
  v_existing public.submissions%rowtype;
begin
  if auth.uid() is null or public.novalearn_my_role() is distinct from 'student' then
    raise exception 'Chỉ học sinh mới được nộp bài.' using errcode = '42501';
  end if;
  select * into v_profile from public.profiles where id = auth.uid();
  select * into v_assignment from public.assignments where id = p_assignment_id;
  if not found then raise exception 'Không tìm thấy bài tập.'; end if;
  if v_profile.class_name is distinct from v_assignment.class_name then
    raise exception 'Bài tập không thuộc lớp của học sinh.' using errcode = '42501';
  end if;
  if p_attachment_path is not null and (
    split_part(p_attachment_path, '/', 1) <> p_assignment_id::text
    or split_part(p_attachment_path, '/', 2) <> auth.uid()::text
  ) then
    raise exception 'Đường dẫn tệp đính kèm không hợp lệ.' using errcode = '42501';
  end if;
  select * into v_existing from public.submissions
  where assignment_id = p_assignment_id and student_id = auth.uid() for update;
  if found and v_existing.score is not null then
    raise exception 'Bài đã được chấm, không thể sửa.';
  end if;
  if found then
    update public.submissions
    set answer = coalesce(p_answer, ''),
        attachment_path = p_attachment_path,
        attachment_name = p_attachment_name,
        submitted_at = now()
    where id = v_existing.id;
  else
    insert into public.submissions (assignment_id, student_id, student_name, answer, attachment_path, attachment_name)
    values (p_assignment_id, auth.uid(), v_profile.full_name, coalesce(p_answer, ''), p_attachment_path, p_attachment_name);
  end if;
end;
$$;

create or replace function public.grade_submission(
  p_submission_id uuid,
  p_score numeric,
  p_feedback text default ''
)
returns void language plpgsql security definer set search_path = public
as $$
declare
  v_submission public.submissions%rowtype;
  v_assignment public.assignments%rowtype;
  v_role text;
begin
  v_role := public.novalearn_my_role();
  if auth.uid() is null or (v_role is distinct from 'admin' and v_role is distinct from 'teacher') then
    raise exception 'Không có quyền chấm bài.' using errcode = '42501';
  end if;
  if v_role = 'teacher' and not public.novalearn_teacher_session_verified() then
    raise exception 'Cần xác minh mã giáo viên cho phiên đăng nhập này.' using errcode = '42501';
  end if;
  select * into v_submission from public.submissions where id = p_submission_id;
  if not found then raise exception 'Không tìm thấy bài nộp.'; end if;
  select * into v_assignment from public.assignments where id = v_submission.assignment_id;
  if v_role = 'teacher' and v_assignment.teacher_id <> auth.uid() then
    raise exception 'Giáo viên chỉ được chấm bài thuộc bài tập mình giao.' using errcode = '42501';
  end if;
  if p_score is null or p_score < 0 or p_score > v_assignment.max_score then
    raise exception 'Điểm phải nằm trong khoảng 0 đến điểm tối đa.';
  end if;
  update public.submissions
  set score = p_score, feedback = coalesce(p_feedback, ''), graded_at = now()
  where id = p_submission_id;
end;
$$;

revoke all on function public.submit_assignment(uuid, text, text, text) from public;
grant execute on function public.submit_assignment(uuid, text, text, text) to authenticated;
revoke all on function public.grade_submission(uuid, numeric, text) from public;
grant execute on function public.grade_submission(uuid, numeric, text) to authenticated;

-- Kho tệp riêng tư cho bài nộp.
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values (
  'assignment-files', 'assignment-files', false, 4194304,
  array['application/pdf','text/plain','image/png','image/jpeg','application/msword','application/vnd.openxmlformats-officedocument.wordprocessingml.document']
)
on conflict (id) do update set public = false, file_size_limit = 4194304;

drop policy if exists "assignment_files_upload_own" on storage.objects;
create policy "assignment_files_upload_own" on storage.objects for insert to authenticated
with check (
  bucket_id = 'assignment-files'
  and split_part(name, '/', 2) = auth.uid()::text
  and exists (
    select 1 from public.assignments a
    join public.profiles p on p.id = auth.uid()
    where a.id::text = split_part(name, '/', 1)
      and p.role = 'student' and p.class_name = a.class_name
  )
);
drop policy if exists "assignment_files_read_related" on storage.objects;
create policy "assignment_files_read_related" on storage.objects for select to authenticated
using (
  bucket_id = 'assignment-files'
  and exists (
    select 1 from public.submissions s
    left join public.assignments a on a.id = s.assignment_id
    where s.attachment_path = name
      and (s.student_id = auth.uid() or public.novalearn_my_role() = 'admin'
        or (public.novalearn_my_role() = 'teacher' and public.novalearn_teacher_session_verified() and a.teacher_id = auth.uid()))
  )
);
