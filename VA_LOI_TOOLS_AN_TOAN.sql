-- OPTIFINE QUANTUESE: VA LOI AN TOAN - KHONG XOA DU LIEU
-- CHI CHAY SQL NAY SAU KHI DA SAO LUU DATABASE.
-- KHONG CHAY LAI 3 BO SCHEMA GOC.
-- Chinh hai RPC hien co; giu nguyen du lieu bang va luot cham.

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

  if now() < v_session.ends_at then
    raise exception 'Chỉ được đánh dấu không làm sau khi hết hạn quiz.';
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
  v_seen uuid[] := array[]::uuid[];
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
    if jsonb_typeof(v_item) <> 'object'
       or nullif(v_item->>'student_id','') is null
       or nullif(v_item->>'score','') is null then
      raise exception 'Mỗi học sinh phải có mã và điểm hợp lệ.';
    end if;
    v_student := (v_item ->> 'student_id')::uuid;
    v_score := (v_item ->> 'score')::numeric;
    if v_student is null or v_score is null then
      raise exception 'Mỗi học sinh phải có mã và điểm hợp lệ.';
    end if;

    if v_student = any(v_seen) then
      raise exception 'Danh sách chấm điểm có học sinh bị lặp.';
    end if;
    v_seen := array_append(v_seen, v_student);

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
