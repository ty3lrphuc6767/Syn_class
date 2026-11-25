# SynClass — Checklist triển khai

## A. GitHub repository hiện có

1. Mở repository hiện có `ty3lrphuc6767/Optifine_quantuse` (nhánh `main`). Cập nhật các tệp hiện có bằng nội dung trong ZIP, giữ cấu trúc thư mục. **Không xóa `.git`, dữ liệu Supabase hoặc chạy SQL lại.** Nếu upload qua GitHub web, phải giải nén trước; đừng đưa nguyên ZIP lên root.
2. Settings → Pages → Deploy from a branch → `main` → `/(root)` → Save.
3. Dùng link theo cấu trúc `https://ty3lrphuc6767.github.io/Optifine_quantuse/`. Nếu truy cập 404 thì kiểm tra Pages/triển khai; không tự ý đổi đường dẫn mã nguồn.

## B. Supabase (không tạo project mới)

- `supabase-config.js` đã giữ URL + **publishable key của dự án mày đang dùng**. Không công khai secret/service-role, `.env`, mật khẩu, JSON sao lưu có dữ liệu cá nhân.
- Trên **chính project** đó phải có `profiles`, `assignments`, `submissions`, `classroom_roster`, `classroom_state`, `teacher_registration_codes`, `class_forum_posts`, `lucky_quiz_sessions`, `group_activities`, `group_activity_members`, `student_behavior_logs` cùng các RPC trong các file schema gốc.
- Deploy hai Edge Functions có tại `supabase/functions` bằng Dashboard → Edge Functions:
  - `admin-manage-user`: Verify JWT **ON**
  - `teacher-access`: Verify JWT **OFF** (hành động `verify` vẫn tự kiểm JWT bằng Supabase Auth; hành động `register` đòi mã mời một lần)
- SQL gốc chỉ lưu để tham khảo, **KHÔNG CHẠY LẠI**. Sau khi sao lưu, chạy file `VA_LOI_TOOLS_AN_TOAN.sql` nếu chưa áp dụng bản vá (chặn trừ điểm quiz trước hạn, chặn chấm trùng) và `VA_BAO_MAT_TAO_TAI_KHOAN.sql` để chống học sinh tự chọn lớp bằng Auth metadata. Kiểm tra file `VA_RANG_BUOC_MA_GIAO_VIEN_TUY_CHON.sql` riêng nếu đã từng gỡ constraint.
- Trong Supabase Authentication → Providers → Email cân nhắc **tắt public signups** cho hệ thống dùng tài khoản do Admin cấp. Trước khi làm phải thử trên project phụ hoặc sao lưu; không tắt email provider đăng nhập. Edge Functions service-role tạo user vẫn hoạt động khi signups công khai bị tắt.

## C. Kiểm thử thật (bắt buộc trước khi đi thi)

Dùng tài khoản thử nghiệm, kiểm thử Admin cấp mã → Giáo viên đăng ký trên máy B → đăng nhập có mã → Admin tạo HS → GV giao bài → HS nộp file → GV chấm → HS thấy điểm. Sau đó kiểm thử Diễn đàn, Sơ đồ lớp, Vòng quay/LuckyQuiz và Bài nhóm của tôi. Đừng thực hiện xóa dữ liệu trên tài khoản thật khi chưa có backup.

## D. Kết quả kiểm tra từ gói mã nguồn

- Chạy kiểm tra cú pháp JS, TypeScript và luồng giao diện có dữ liệu giả lập.
- Chưa kết nối trực tiếp được Supabase thật trong môi trường test; các bài test giả lập **không phải** kiểm chứng bảo mật hoặc đồng bộ trên backend thật.
- Không có kho ảnh riêng trong repository gốc; `assets` chỉ cần cho tài nguyên bổ sung (logo hiện là SVG/CSS nội tuyến).
