-- NovaLearn V2: SƠ ĐỒ LỚP - chạy SAU supabase-schema.sql và SUPABASE_NANG_CAP_V2.sql.
-- Không xóa hồ sơ, bài tập, mã giáo viên hay tài khoản hiện có.

-- 1) Chặn lớp vượt 45 học sinh, ngay cả khi có nhiều yêu cầu đồng thời.
create or replace function public.nl_class_limit_45()
returns trigger language plpgsql security definer set search_path = '' as $$
declare v_count integer;
begin
  if new.role <> 'student' or new.class_name is null or btrim(new.class_name) = '' then
    return new;
  end if;
  perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended('novalearn-class:' || new.class_name, 0));
  select count(*) into v_count from public.profiles p
  where p.role = 'student' and p.class_name = new.class_name and p.id <> new.id;
  if v_count >= 45 then
    raise exception 'Lớp % đã đủ 45 học sinh.', new.class_name using errcode = '23514';
  end if;
  return new;
end;
$$;
drop trigger if exists nl_class_limit_profiles on public.profiles;
create trigger nl_class_limit_profiles
before insert or update of class_name, role on public.profiles
for each row execute function public.nl_class_limit_45();

-- 2) Danh bạ riêng cho sơ đồ. Học sinh chỉ xem tên bạn cùng lớp,
-- không được đọc toàn bộ hồ sơ/mã tài khoản của bạn khác.
create table if not exists public.classroom_roster (
  student_id uuid primary key references public.profiles(id) on delete cascade,
  class_name text not null,
  full_name text not null,
  updated_at timestamptz not null default now()
);
create index if not exists classroom_roster_class_idx on public.classroom_roster(class_name);
alter table public.classroom_roster enable row level security;
revoke all on public.classroom_roster from anon, authenticated;
grant select on public.classroom_roster to authenticated;
drop policy if exists nl_classroom_roster_read on public.classroom_roster;
create policy nl_classroom_roster_read on public.classroom_roster
for select to authenticated using (
  public.novalearn_my_role() = 'admin'
  or (public.novalearn_my_role() = 'student' and class_name = public.novalearn_my_class())
  or (public.novalearn_my_role() = 'teacher'
      and public.novalearn_teacher_session_verified()
      and class_name = any(public.novalearn_my_classes()))
);

create or replace function public.nl_sync_classroom_roster()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if new.role = 'student' and new.class_name is not null and btrim(new.class_name) <> '' then
    insert into public.classroom_roster(student_id, class_name, full_name, updated_at)
    values(new.id, new.class_name, new.full_name, now())
    on conflict (student_id) do update set
      class_name = excluded.class_name,
      full_name = excluded.full_name,
      updated_at = now();
  else
    delete from public.classroom_roster where student_id = new.id;
  end if;
  return new;
end;
$$;
drop trigger if exists nl_classroom_roster_profiles on public.profiles;
create trigger nl_classroom_roster_profiles
after insert or update of role, class_name, full_name on public.profiles
for each row execute function public.nl_sync_classroom_roster();
insert into public.classroom_roster(student_id, class_name, full_name)
select id, class_name, full_name from public.profiles
where role='student' and nullif(btrim(class_name),'') is not null
on conflict (student_id) do update set
 class_name=excluded.class_name, full_name=excluded.full_name, updated_at=now();
delete from public.classroom_roster r where not exists (
  select 1 from public.profiles p where p.id=r.student_id
  and p.role='student' and p.class_name=r.class_name
);

-- 3) Một dòng sơ đồ / lớp; seats: student_uuid -> 0..55;
-- assignments: student_uuid -> {"group":1..4,"roles":["Lớp trưởng",...]}
create table if not exists public.classroom_state (
  class_name text primary key,
  seats jsonb not null default '{}'::jsonb,
  assignments jsonb not null default '{}'::jsonb,
  revision bigint not null default 1,
  updated_at timestamptz not null default now(),
  updated_by uuid references auth.users(id) on delete set null,
  constraint nl_class_state_json_object check (
    jsonb_typeof(seats)='object' and jsonb_typeof(assignments)='object'
  ),
  constraint nl_class_state_revision check (revision >= 1),
  constraint nl_class_state_class_name check (char_length(btrim(class_name)) between 1 and 40)
);
alter table public.classroom_state enable row level security;
revoke all on public.classroom_state from anon, authenticated;
grant select, insert, update on public.classroom_state to authenticated;
drop policy if exists nl_class_state_read on public.classroom_state;
create policy nl_class_state_read on public.classroom_state
for select to authenticated using (
  public.novalearn_my_role()='admin'
  or (public.novalearn_my_role()='student' and class_name=public.novalearn_my_class())
  or (public.novalearn_my_role()='teacher' and public.novalearn_teacher_session_verified()
      and class_name=any(public.novalearn_my_classes()))
);
drop policy if exists nl_class_state_insert on public.classroom_state;
create policy nl_class_state_insert on public.classroom_state
for insert to authenticated with check (
  public.novalearn_my_role()='admin'
  or (public.novalearn_my_role()='teacher' and public.novalearn_teacher_session_verified()
      and class_name=any(public.novalearn_my_classes()))
);
drop policy if exists nl_class_state_update on public.classroom_state;
create policy nl_class_state_update on public.classroom_state
for update to authenticated using (
  public.novalearn_my_role()='admin'
  or (public.novalearn_my_role()='teacher' and public.novalearn_teacher_session_verified()
      and class_name=any(public.novalearn_my_classes()))
) with check (
  public.novalearn_my_role()='admin'
  or (public.novalearn_my_role()='teacher' and public.novalearn_teacher_session_verified()
      and class_name=any(public.novalearn_my_classes()))
);

-- 4) Trigger server kiểm tra ghế trùng, học sinh sai lớp, vai trò và tổ.
-- Người dùng không thể tự gán vị trí cho người ngoài lớp bằng REST API.
create or replace function public.nl_check_classroom_state()
returns trigger language plpgsql security definer set search_path = '' as $$
declare
  v_id text;
  v_value jsonb;
  v_seat integer;
  v_seen integer[] := '{}'::integer[];
  v_roles jsonb;
  v_role text;
  v_grp integer;
  v_count integer;
  v_allowed text[] := array[
    'Lớp trưởng','Lớp phó học tập','Lớp phó kỷ luật',
    'Lớp phó văn thể mỹ','Tổ trưởng','Tổ phó'
  ];
begin
  if tg_op='UPDATE' and new.class_name <> old.class_name then
    raise exception 'Không cho đổi lớp của sơ đồ.';
  end if;
  if jsonb_typeof(new.seats) <> 'object' or jsonb_typeof(new.assignments) <> 'object' then
    raise exception 'Dữ liệu sơ đồ phải là JSON object.';
  end if;
  select count(*) into v_count from public.profiles
  where role='student' and class_name=new.class_name;
  if v_count > 45 then raise exception 'Lớp vượt quá 45 học sinh.'; end if;

  for v_id, v_value in select key, value from pg_catalog.jsonb_each(new.seats) loop
    if v_id !~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'
       or not exists (select 1 from public.profiles where id=v_id::uuid and role='student' and class_name=new.class_name) then
      raise exception 'Có học sinh không thuộc lớp trong sơ đồ.';
    end if;
    if jsonb_typeof(v_value) <> 'number' or (v_value #>> '{}') !~ '^[0-9]+$' then
      raise exception 'Vị trí ghế phải là số nguyên.';
    end if;
    v_seat := (v_value #>> '{}')::integer;
    if v_seat < 0 or v_seat > 55 then raise exception 'Ghế phải nằm trong khoảng 0-55.'; end if;
    if v_seat = any(v_seen) then raise exception 'Một ghế không thể có hai học sinh.'; end if;
    v_seen := pg_catalog.array_append(v_seen, v_seat);
  end loop;
  for v_id, v_value in select key, value from pg_catalog.jsonb_each(new.assignments) loop
    if v_id !~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'
       or not exists (select 1 from public.profiles where id=v_id::uuid and role='student' and class_name=new.class_name) then
      raise exception 'Chức vụ không thuộc học sinh của lớp.';
    end if;
    if jsonb_typeof(v_value) <> 'object' then raise exception 'Thông tin chức vụ không hợp lệ.'; end if;
    v_roles := v_value->'roles';
    if jsonb_typeof(v_roles) <> 'array' or pg_catalog.jsonb_array_length(v_roles)>6 then
      raise exception 'Danh sách chức vụ không hợp lệ.';
    end if;
    for v_role in select jsonb_array_elements_text(v_roles) loop
      if v_role is null or v_role <> all(v_allowed) then raise exception 'Tên chức vụ không hợp lệ.'; end if;
    end loop;
    if jsonb_typeof(v_value->'group') <> 'number' or (v_value->>'group') !~ '^[1-4]$' then
      raise exception 'Tổ phải thuộc 1 đến 4.';
    end if;
    v_grp := (v_value->>'group')::integer;
  end loop;
  new.updated_by := auth.uid();
  new.updated_at := now();
  if tg_op='INSERT' then new.revision := 1;
  else new.revision := old.revision + 1; end if;
  return new;
end;
$$;
drop trigger if exists nl_classroom_state_guard on public.classroom_state;
create trigger nl_classroom_state_guard
before insert or update on public.classroom_state
for each row execute function public.nl_check_classroom_state();