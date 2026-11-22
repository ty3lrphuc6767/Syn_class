-- OPTIFINE QUANTUESE - VA BAO MAT DANG KY TU DO
-- AP DUNG SAU KHI SAO LUU DATABASE, KHONG CHAY LAI SCHEMA GOC.
-- Nguoi bat ky KHONG duoc tu khai class_name trong Auth metadata de vao lop.
-- Admin Edge Function se gan class_name SAU KHI da tao Auth user, qua service-role.
-- Chu y: KHONG SUA PROFILE HIEN CO; chi anh huong tai khoan moi.

create or replace function public.novalearn_handle_new_user()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  insert into public.profiles (id, username, full_name, role, class_name)
  values (
    new.id,
    lower(coalesce(nullif(new.raw_user_meta_data->>'username', ''),
      split_part(coalesce(new.email, ''), '@', 1))),
    coalesce(nullif(new.raw_user_meta_data->>'full_name', ''),
      split_part(coalesce(new.email, 'Người dùng'), '@', 1)),
    'student',
    null
  )
  on conflict (id) do nothing;
  return new;
end;
$$;

-- KIEM TRA SAU KHI CHAY: tao thu tai khoan moi tu Admin,
-- xac nhan profile sinh vien duoc gan lop khi API quan tri hoan tat.
-- Can ket hop tat tinh nang sign-ups cong khai trong Supabase Auth
-- neu du an chi cho phep Admin/GV duoc cap ma tao tai khoan.
