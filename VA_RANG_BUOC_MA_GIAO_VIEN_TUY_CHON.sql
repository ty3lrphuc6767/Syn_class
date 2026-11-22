-- OPTIFINE QUANTUESE: CHỈ DÙNG KHI DBA XÁC NHẬN RẰNG
-- teacher_reg_used_pair ĐÃ BỊ GỠ Ở SQL CŨ VÀ MUỐN KHÔI PHỤC RÀNG BUỘC.
-- KHÔNG CHẠY ĐỒNG LOẠT: SAO LƯU VÀ KIỂM TRA DỮ LIỆU TRƯỚC.
-- Giải thích: used_by có thể NULL khi xóa user khỏi auth.users,
-- nhưng used_at phải GIỮ để mã đã dùng không thể dùng lần hai.

-- Kiểm tra hàng không phù hợp trước (nếu có -> xử lý riêng):
select id, code_hint, used_by, used_at
from public.teacher_registration_codes
where used_by is not null and used_at is null;

-- Khi truy vấn trên trả về 0 hàng, có thể chạy 2 câu dưới:
-- ALTER TABLE public.teacher_registration_codes
--   DROP CONSTRAINT IF EXISTS teacher_reg_used_pair;
-- ALTER TABLE public.teacher_registration_codes
--   ADD CONSTRAINT teacher_reg_used_pair
--   CHECK (used_by IS NULL OR used_at IS NOT NULL);
