-- =========================================================
-- NOVALEARN: TOOLS + VÒNG QUAY + BÀI NHÓM + DIỄN ĐÀN LỚP
-- Chạy sau supabase-schema.sql và classroom-schema.sql
-- =========================================================

create extension if not exists pgcrypto;

-- Điểm rèn luyện mặc định của học sinh: 100
alter table public.profiles
add column if not exists conduct_score smallint not null default 100
check (conduct_score between 0 and 100);

-- =========================================================
-- 1. VÒNG QUAY MAY MẮN VÀ QUIZ
-- =========================================================

create table if not exists public.lucky_quiz_sessions (
  id uuid primary key default gen_random_uuid(),
  class_name text not null,
  selected_student_id uuid not null references public.profiles(id) on delete cascade,
  created_by uuid not null references public.profiles(id) on delete restrict,

  questions jsonb not null,
  question_count smallint not null check (question_count between 2 and 3),

  penalty_points smallint not null default 1 check (penalty_points between 1 and 10),
  time_limit_minutes smallint not null default 5 check (time_limit_minutes between 2 and 30),

  status text not null default 'open'
    check (status in ('open', 'completed')),

  created_at timestamptz not null default now(),
  ends_at timestamptz not null default (now() + interval '5 minutes'),
  completed_at timestamptz,

  constraint lucky_questions_array
    check (jsonb_typeof(questions) = 'array')
);

create table if not exists public.lucky_quiz_answer_keys (
  session_id uuid primary key
    references public.lucky_quiz_sessions(id)
    on delete cascade,

  answer_key jsonb not null,

  constraint lucky_answer_key_array
    check (jsonb_typeof(answer_key) = 'array')
);

create table if not exists public.lucky_quiz_attempts (
  id uuid primary key default gen_random_uuid(),

  session_id uuid not null unique
    references public.lucky_quiz_sessions(id)
    on delete cascade,

  student_id uuid not null
    references public.profiles(id)
    on delete cascade,

  answers jsonb not null default '[]'::jsonb,
  correct_count smallint not null default 0,
  total_questions smallint not null check (total_questions between 2 and 3),

  outcome text not null
    check (outcome in ('passed', 'failed', 'no_response')),

  penalty_applied smallint not null default 0
    check (penalty_applied >= 0),

  submitted_at timestamptz not null default now()
);

-- =========================================================
-- 2. LỊCH SỬ ĐIỂM RÈN LUYỆN TRONG PROFILE
-- =========================================================

create table if not exists public.student_behavior_logs (
  id uuid primary key default gen_random_uuid(),

  student_id uuid not null
    references public.profiles(id)
    on delete cascade,

  class_name text not null,

  delta smallint not null check (delta < 0),
  reason text not null,

  lucky_session_id uuid unique
    references public.lucky_quiz_sessions(id)
    on delete set null,

  created_by uuid
    references public.profiles(id)
    on delete set null,

  created_at timestamptz not null default now()
);

create index if not exists lucky_quiz_sessions_class_idx
on public.lucky_quiz_sessions(class_name, created_at desc);

create index if not exists behavior_logs_student_idx
on public.student_behavior_logs(student_id, created_at desc);

-- =========================================================
-- 3. BÀI NHÓM NGẪU NHIÊN
-- =========================================================

create table if not exists public.group_activities (
  id uuid primary key default gen_random_uuid(),

  class_name text not null,
  title text not null check (char_length(title) between 1 and 120),

  group_count smallint not null check (group_count between 2 and 12),
  time_limit_minutes smallint not null check (time_limit_minutes between 2 and 30),
  penalty_points smallint not null default 1 check (penalty_points between 1 and 10),

  groups jsonb not null check (jsonb_typeof(groups) = 'array'),

  created_by uuid not null
    references public.profiles(id)
    on delete restrict,

  created_at timestamptz not null default now(),
  ends_at timestamptz not null,

  status text not null default 'open'
    check (status in ('open', 'completed'))
);

create table if not exists public.group_activity_members (
  activity_id uuid not null
    references public.group_activities(id)
    on delete cascade,

  student_id uuid not null
    references public.profiles(id)
    on delete cascade,

  group_number smallint not null check (group_number > 0),

  score numeric(4,2),
  graded_at timestamptz,

  primary key (activity_id, student_id),

  check (score is null or score between 0 and 10)
);

create index if not exists group_activities_class_idx
on public.group_activities(class_name, created_at desc);

-- =========================================================
-- 4. DIỄN ĐÀN TỪNG LỚP
-- =========================================================

create table if not exists public.class_forum_posts (
  id uuid primary key default gen_random_uuid(),

  class_name text not null,

  author_id uuid not null
    references public.profiles(id)
    on delete cascade,

  author_name text not null,

  title text not null check (char_length(title) between 1 and 120),
  content text not null check (char_length(content) between 1 and 3000),

  created_at timestamptz not null default now()
);

create index if not exists forum_posts_class_idx
on public.class_forum_posts(class_name, created_at desc);

-- =========================================================
-- 5. CÁC HÀM KIỂM TRA QUYỀN
-- =========================================================

create or replace function public.nl_lucky_can_manage(p_class_name text)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (
    select 1
    from public.profiles p
    where p.id = auth.uid()
      and (
        p.role = 'admin'
        or (
          p.role = 'teacher'
          and public.novalearn_teacher_session_verified()
          and p_class_name = any(p.classes)
        )
      )
  );
$$;

create or replace function public.nl_is_class_member(p_class_name text)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (
    select 1
    from public.profiles p
    where p.id = auth.uid()
      and (
        p.role = 'admin'

        or (
          p.role = 'teacher'
          and public.novalearn_teacher_session_verified()
          and p_class_name = any(p.classes)
        )

        or (
          p.role = 'student'
          and p.class_name = p_class_name
        )
      )
  );
$$;

-- =========================================================
-- 6. RLS: KHÓA DỮ LIỆU THEO TỪNG LỚP
-- =========================================================

alter table public.lucky_quiz_sessions enable row level security;
alter table public.lucky_quiz_answer_keys enable row level security;
alter table public.lucky_quiz_attempts enable row level security;
alter table public.student_behavior_logs enable row level security;

alter table public.group_activities enable row level security;
alter table public.group_activity_members enable row level security;
alter table public.class_forum_posts enable row level security;

revoke all on public.lucky_quiz_sessions from anon, authenticated;
revoke all on public.lucky_quiz_answer_keys from anon, authenticated;
revoke all on public.lucky_quiz_attempts from anon, authenticated;
revoke all on public.student_behavior_logs from anon, authenticated;

revoke all on public.group_activities from anon, authenticated;
revoke all on public.group_activity_members from anon, authenticated;
revoke all on public.class_forum_posts from anon, authenticated;

grant select on public.lucky_quiz_sessions to authenticated;
grant select on public.lucky_quiz_attempts to authenticated;
grant select on public.student_behavior_logs to authenticated;

grant select on public.group_activities to authenticated;
grant select on public.group_activity_members to authenticated;

grant select, insert on public.class_forum_posts to authenticated;

drop policy if exists lucky_sessions_read
on public.lucky_quiz_sessions;

create policy lucky_sessions_read
on public.lucky_quiz_sessions
for select
to authenticated
using (
  selected_student_id = auth.uid()
  or public.nl_lucky_can_manage(class_name)
);

drop policy if exists lucky_attempts_read
on public.lucky_quiz_attempts;

create policy lucky_attempts_read
on public.lucky_quiz_attempts
for select
to authenticated
using (
  student_id = auth.uid()

  or exists (
    select 1
    from public.lucky_quiz_sessions s
    where s.id = lucky_quiz_attempts.session_id
      and public.nl_lucky_can_manage(s.class_name)
  )
);

drop policy if exists behavior_logs_read
on public.student_behavior_logs;

create policy behavior_logs_read
on public.student_behavior_logs
for select
to authenticated
using (
  student_id = auth.uid()
  or public.nl_lucky_can_manage(class_name)
);

drop policy if exists group_activities_read
on public.group_activities;

create policy group_activities_read
on public.group_activities
for select
to authenticated
using (
  public.nl_is_class_member(class_name)
);

drop policy if exists group_members_read
on public.group_activity_members;

create policy group_members_read
on public.group_activity_members
for select
to authenticated
using (
  student_id = auth.uid()

  or exists (
    select 1
    from public.group_activities a
    where a.id = group_activity_members.activity_id
      and public.nl_lucky_can_manage(a.class_name)
  )
);

drop policy if exists forum_read_own_class
on public.class_forum_posts;

create policy forum_read_own_class
on public.class_forum_posts
for select
to authenticated
using (
  public.nl_is_class_member(class_name)
);

drop policy if exists forum_insert_own_class
on public.class_forum_posts;

create policy forum_insert_own_class
on public.class_forum_posts
for insert
to authenticated
with check (
  author_id = auth.uid()
  and public.nl_is_class_member(class_name)

  and exists (
    select 1
    from public.profiles p
    where p.id = auth.uid()
      and (
        p.role <> 'student'
        or p.class_name = class_name
      )
  )
);

-- =========================================================
-- 7. TẠO QUIZ TỪ VÒNG QUAY
-- =========================================================

create or replace function public.nl_create_lucky_quiz(
  p_class_name text,
  p_student_id uuid,
  p_questions jsonb,
  p_answer_key jsonb,
  p_penalty_points smallint default 1,
  p_time_limit_minutes smallint default 5
)
returns uuid
language plpgsql
security definer
set search_path = public
as $$
declare
  v_id uuid;
  v_count integer;
begin
  if not public.nl_lucky_can_manage(p_class_name) then
    raise exception 'Bạn không có quyền tạo vòng quay cho lớp này.';
  end if;

  if jsonb_typeof(p_questions) <> 'array'
     or jsonb_typeof(p_answer_key) <> 'array' then
    raise exception 'Dữ liệu câu hỏi không hợp lệ.';
  end if;

  v_count := jsonb_array_length(p_questions);

  if v_count not between 2 and 3
     or jsonb_array_length(p_answer_key) <> v_count then
    raise exception 'Quiz phải có từ 2 đến 3 câu hỏi.';
  end if;

  if p_time_limit_minutes not between 2 and 30 then
    raise exception 'Thời gian quiz phải từ 2 đến 30 phút.';
  end if;

  if not exists (
    select 1
    from public.profiles
    where id = p_student_id
      and role = 'student'
      and class_name = p_class_name
  ) then
    raise exception 'Học sinh không thuộc lớp đã chọn.';
  end if;

  if exists (
    select 1
    from public.lucky_quiz_sessions
    where selected_student_id = p_student_id
      and status = 'open'
  ) then
    raise exception 'Học sinh này vẫn còn một quiz chưa hoàn thành.';
  end if;

  insert into public.lucky_quiz_sessions (
    class_name,
    selected_student_id,
    created_by,
    questions,
    question_count,
    penalty_points,
    time_limit_minutes,
    ends_at
  )
  values (
    p_class_name,
    p_student_id,
    auth.uid(),
    p_questions,
    v_count,
    greatest(1, least(p_penalty_points, 10)),
    p_time_limit_minutes,
    now() + make_interval(mins => p_time_limit_minutes)
  )
  returning id into v_id;

  insert into public.lucky_quiz_answer_keys (
    session_id,
    answer_key
  )
  values (
    v_id,
    p_answer_key
  );

  return v_id;
end;
$$;

-- =========================================================
-- 8. HỌC SINH NỘP QUIZ
-- =========================================================

create or replace function public.nl_submit_lucky_quiz(
  p_session_id uuid,
  p_answers jsonb
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_session public.lucky_quiz_sessions%rowtype;
  v_key jsonb;
  v_correct integer := 0;
  v_i integer;
  v_outcome text;
  v_penalty integer := 0;
begin
  select *
  into v_session
  from public.lucky_quiz_sessions
  where id = p_session_id
  for update;

  if not found
     or v_session.selected_student_id <> auth.uid() then
    raise exception 'Bạn không có quiz hợp lệ để nộp.';
  end if;

  if v_session.status <> 'open' then
    raise exception 'Quiz này đã được xử lý.';
  end if;

  if now() > v_session.ends_at then
    raise exception 'Đã hết thời gian làm quiz.';
  end if;

  if jsonb_typeof(p_answers) <> 'array'
     or jsonb_array_length(p_answers) <> v_session.question_count then
    raise exception 'Bạn cần trả lời đủ tất cả câu hỏi.';
  end if;

  select answer_key
  into v_key
  from public.lucky_quiz_answer_keys
  where session_id = p_session_id;

  for v_i in 0..(v_session.question_count - 1) loop
    if (p_answers ->> v_i) ~ '^[0-9]+$'
      and (v_key ->> v_i) ~ '^[0-9]+$'
      and (p_answers ->> v_i)::integer = (v_key ->> v_i)::integer then
      v_correct := v_correct + 1;
    end if;
  end loop;

  v_outcome := case
    when v_correct = v_session.question_count then 'passed'
    else 'failed'
  end;

  v_penalty := case
    when v_outcome = 'failed' then v_session.penalty_points
    else 0
  end;

  insert into public.lucky_quiz_attempts (
    session_id,
    student_id,
    answers,
    correct_count,
    total_questions,
    outcome,
    penalty_applied
  )
  values (
    p_session_id,
    auth.uid(),
    p_answers,
    v_correct,
    v_session.question_count,
    v_outcome,
    v_penalty
  );

  update public.lucky_quiz_sessions
  set status = 'completed',
      completed_at = now()
  where id = p_session_id;

  if v_penalty > 0 then
    update public.profiles
    set conduct_score = greatest(0, conduct_score - v_penalty)
    where id = auth.uid();

    insert into public.student_behavior_logs (
      student_id,
      class_name,
      delta,
      reason,
      lucky_session_id,
      created_by
    )
    values (
      auth.uid(),
      v_session.class_name,
      -v_penalty,
      'Không đạt quiz vòng quay may mắn',
      p_session_id,
      v_session.created_by
    );
  end if;

  return jsonb_build_object(
    'outcome', v_outcome,
    'correct_count', v_correct,
    'total_questions', v_session.question_count,
    'penalty_applied', v_penalty
  );
end;
$$;

-- =========================================================
-- 9. GIÁO VIÊN ĐÁNH DẤU HỌC SINH KHÔNG LÀM QUIZ
-- =========================================================

create or replace function public.nl_mark_lucky_no_response(
  p_session_id uuid
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_session public.lucky_quiz_sessions%rowtype;
begin
  select *
  into v_session
  from public.lucky_quiz_sessions
  where id = p_session_id
  for update;

  if not found
     or not public.nl_lucky_can_manage(v_session.class_name) then
    raise exception 'Bạn không có quyền xử lý quiz này.';
  end if;

  if v_session.status <> 'open' then
    raise exception 'Quiz này đã được xử lý.';
  end if;

  insert into public.lucky_quiz_attempts (
    session_id,
    student_id,
    answers,
    correct_count,
    total_questions,
    outcome,
    penalty_applied
  )
  values (
    v_session.id,
    v_session.selected_student_id,
    '[]'::jsonb,
    0,
    v_session.question_count,
    'no_response',
    v_session.penalty_points
  );

  update public.lucky_quiz_sessions
  set status = 'completed',
      completed_at = now()
  where id = v_session.id;

  update public.profiles
  set conduct_score = greatest(0, conduct_score - v_session.penalty_points)
  where id = v_session.selected_student_id;

  insert into public.student_behavior_logs (
    student_id,
    class_name,
    delta,
    reason,
    lucky_session_id,
    created_by
  )
  values (
    v_session.selected_student_id,
    v_session.class_name,
    -v_session.penalty_points,
    'Không làm quiz vòng quay may mắn',
    v_session.id,
    auth.uid()
  );

  return jsonb_build_object(
    'outcome', 'no_response',
    'penalty_applied', v_session.penalty_points
  );
end;
$$;

-- =========================================================
-- 10. TẠO BÀI NHÓM VÀ CHIA NGẪU NHIÊN
-- =========================================================

create or replace function public.nl_create_group_activity(
  p_class_name text,
  p_title text,
  p_group_count smallint,
  p_groups jsonb,
  p_time_limit_minutes smallint default 10,
  p_penalty_points smallint default 1
)
returns uuid
language plpgsql
security definer
set search_path = public
as $$
declare
  v_id uuid;
  v_group jsonb;
  v_student text;
  v_group_no integer := 0;
begin
  if not public.nl_lucky_can_manage(p_class_name) then
    raise exception 'Bạn không có quyền tạo bài nhóm cho lớp này.';
  end if;

  if coalesce(length(trim(p_title)), 0) = 0 then
    raise exception 'Tên bài nhóm không được để trống.';
  end if;

  if p_group_count not between 2 and 12
     or p_time_limit_minutes not between 2 and 30 then
    raise exception 'Số nhóm hoặc thời gian không hợp lệ.';
  end if;

  if jsonb_typeof(p_groups) <> 'array'
     or jsonb_array_length(p_groups) <> p_group_count then
    raise exception 'Dữ liệu chia nhóm không hợp lệ.';
  end if;

  insert into public.group_activities (
    class_name,
    title,
    group_count,
    time_limit_minutes,
    penalty_points,
    groups,
    created_by,
    ends_at
  )
  values (
    p_class_name,
    trim(p_title),
    p_group_count,
    p_time_limit_minutes,
    greatest(1, least(p_penalty_points, 10)),
    p_groups,
    auth.uid(),
    now() + make_interval(mins => p_time_limit_minutes)
  )
  returning id into v_id;

  for v_group in
    select value from jsonb_array_elements(p_groups)
  loop
    v_group_no := v_group_no + 1;

    for v_student in
      select value #>> '{}' from jsonb_array_elements(v_group)
    loop
      if not exists (
        select 1
        from public.profiles
        where id = v_student::uuid
          and role = 'student'
          and class_name = p_class_name
      ) then
        raise exception 'Danh sách nhóm có học sinh không thuộc lớp.';
      end if;

      insert into public.group_activity_members (
        activity_id,
        student_id,
        group_number
      )
      values (
        v_id,
        v_student::uuid,
        v_group_no
      );
    end loop;
  end loop;

  return v_id;
end;
$$;

-- =========================================================
-- 11. CHẤM BÀI NHÓM TỪNG HỌC SINH
-- Dưới 5: trừ điểm rèn luyện + lưu profile
-- =========================================================

create or replace function public.nl_grade_group_members(
  p_activity_id uuid,
  p_scores jsonb
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v public.group_activities%rowtype;
  v_item jsonb;
  v_student uuid;
  v_score numeric;
  v_count integer := 0;
  v_penalized integer := 0;
begin
  select *
  into v
  from public.group_activities
  where id = p_activity_id
  for update;

  if not found
     or not public.nl_lucky_can_manage(v.class_name) then
    raise exception 'Bạn không có quyền chấm bài nhóm này.';
  end if;

  if v.status = 'completed' then
    raise exception 'Bài nhóm này đã được chấm.';
  end if;

  if jsonb_typeof(p_scores) <> 'array' then
    raise exception 'Danh sách điểm không hợp lệ.';
  end if;

  for v_item in
    select value from jsonb_array_elements(p_scores)
  loop
    v_student := (v_item ->> 'student_id')::uuid;
    v_score := (v_item ->> 'score')::numeric;

    if v_score not between 0 and 10
      or not exists (
        select 1
        from public.group_activity_members
        where activity_id = p_activity_id
          and student_id = v_student
      ) then
      raise exception 'Có điểm hoặc học sinh không hợp lệ.';
    end if;

    update public.group_activity_members
    set score = v_score,
        graded_at = now()
    where activity_id = p_activity_id
      and student_id = v_student;

    v_count := v_count + 1;

    if v_score < 5 then
      update public.profiles
      set conduct_score = greatest(0, conduct_score - v.penalty_points)
      where id = v_student;

      insert into public.student_behavior_logs (
        student_id,
        class_name,
        delta,
        reason,
        created_by
      )
      values (
        v_student,
        v.class_name,
        -v.penalty_points,
        'Bài nhóm dưới 5 điểm: ' || v.title,
        auth.uid()
      );

      v_penalized := v_penalized + 1;
    end if;
  end loop;

  if v_count <> (
    select count(*)
    from public.group_activity_members
    where activity_id = p_activity_id
  ) then
    raise exception 'Phải nhập điểm cho đầy đủ học sinh trong bài nhóm.';
  end if;

  update public.group_activities
  set status = 'completed'
  where id = p_activity_id;

  return jsonb_build_object(
    'students', v_count,
    'penalized', v_penalized
  );
end;
$$;

-- =========================================================
-- 12. CẤP QUYỀN CHẠY CÁC HÀM
-- =========================================================

revoke all on function public.nl_create_lucky_quiz(text, uuid, jsonb, jsonb, smallint, smallint) from public;
revoke all on function public.nl_submit_lucky_quiz(uuid, jsonb) from public;
revoke all on function public.nl_mark_lucky_no_response(uuid) from public;
revoke all on function public.nl_create_group_activity(text, text, smallint, jsonb, smallint, smallint) from public;
revoke all on function public.nl_grade_group_members(uuid, jsonb) from public;

grant execute on function public.nl_create_lucky_quiz(text, uuid, jsonb, jsonb, smallint, smallint) to authenticated;
grant execute on function public.nl_submit_lucky_quiz(uuid, jsonb) to authenticated;
grant execute on function public.nl_mark_lucky_no_response(uuid) to authenticated;
grant execute on function public.nl_create_group_activity(text, text, smallint, jsonb, smallint, smallint) to authenticated;
grant execute on function public.nl_grade_group_members(uuid, jsonb) to authenticated;