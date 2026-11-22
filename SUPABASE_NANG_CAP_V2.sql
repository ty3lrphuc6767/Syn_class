-- NovaLearn V2 - chỉ bổ sung kho mã đăng ký giáo viên, KHÔNG xóa dữ liệu cũ.
-- Chạy duy nhất file này SAU KHI đã chạy supabase-schema.sql bản trước.
-- Có thể chạy lại an toàn; không xóa, không thay thế profiles / bài tập / điểm.

create table if not exists public.teacher_registration_codes (
  id uuid primary key default gen_random_uuid(),
  code_hash text not null unique,
  code_hint text not null,
  label text not null default '',
  subject text not null,
  classes text[] not null default '{}',
  issued_by uuid references auth.users(id) on delete set null,
  issued_at timestamptz not null default now(),
  expires_at timestamptz not null,
  used_by uuid references auth.users(id) on delete set null,
  used_at timestamptz,
  revoked_at timestamptz,
  constraint teacher_reg_code_hash_format check (code_hash ~ '^[0-9a-f]{64}$'),
  constraint teacher_reg_expiry check (expires_at > issued_at),
  constraint teacher_reg_used_pair check ((used_by is null) = (used_at is null))
);

alter table public.teacher_registration_codes enable row level security;

revoke all on public.teacher_registration_codes from anon, authenticated;
grant select on public.teacher_registration_codes to authenticated;
grant all on public.teacher_registration_codes to service_role;

drop policy if exists "teacher_registration_codes_admin_read" on public.teacher_registration_codes;
create policy "teacher_registration_codes_admin_read"
  on public.teacher_registration_codes for select to authenticated
  using (public.novalearn_my_role() = 'admin');

-- Admin cấp mã và máy chủ tiêu thụ mã bằng service-role; trình duyệt không
-- có quyền INSERT/UPDATE/DELETE bảng này và không xem được mã gốc.
-- Khi đăng ký thành công, mã được đánh dấu USED trong cùng một UPDATE có điều kiện.
