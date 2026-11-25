> **Lưu ý:** Gói này là bản chuẩn bị đổi thương hiệu. Tên repository và URL GitHub Pages thực tế vẫn chưa đổi. Hệ thống Supabase giữ nguyên các định danh kỹ thuật (`NOVALEARN_CONFIG`, địa chỉ email nội bộ) để tránh lỗi đăng nhập.

# SynClass — School Edition V2.209

**Website quản lý học tập** dùng GitHub Pages (HTML/CSS/JavaScript) và Supabase (Auth, PostgreSQL/RLS, Storage, Edge Functions). Website sử dụng nhận diện **SynClass** trên giao diện; tên kỹ thuật cũ (`NovaSupabase`, `NOVALEARN_CONFIG`, `novalearn.school`, tên PostgreSQL) vẫn giữ vì tài khoản đã tạo phụ thuộc vào chúng.

## Các chức năng

- **Admin:** đăng nhập, quản lý tài khoản, cấp/thu hồi mã đăng ký giáo viên, thời khóa biểu, giao bài, xem bài nộp, sao lưu dữ liệu, sơ đồ lớp, Tools và diễn đàn.
- **Giáo viên:** đăng ký bằng mã được Admin cấp, xác minh mã theo phiên, quản lý các lớp được phân quyền, giao bài, chấm bài, tạo nhóm ngẫu nhiên, quay LuckyQuiz, xem/sửa sơ đồ lớp, diễn đàn theo lớp.
- **Học sinh:** đăng nhập, xem thời khóa biểu/bài tập, nộp câu trả lời và file, xem điểm & điểm rèn luyện, diễn đàn lớp, LuckyQuiz, và **Bài nhóm của tôi** (thành viên, thời hạn, điểm).
- Dữ liệu trong Supabase được phân quyền RLS; vai trò và quyền quan trọng được xác nhận ở server.

## Chuẩn bị trước khi triển khai

**Đọc file [`CHAY_TRUOC_KHI_UPLOAD.md`](CHAY_TRUOC_KHI_UPLOAD.md)** trước. Nếu tạo repository GitHub mới, upload cả thư mục `supabase/functions` và `assets`, không chỉ các file `.html`/`.js`.

1. Cập nhật các tệp của repository hiện có `ty3lrphuc6767/Optifine_quantuse` trên nhánh `main`. Giữ nguyên URL Pages hiện tại cho đến khi chủ repo chủ động đổi tên.
2. Settings → Pages → Deploy from branch → `main` → `/(root)`.
3. Giữ `supabase-config.js` với URL và publishable key của **Supabase project hiện có**. Tuyệt đối không đưa service role, mật khẩu hoặc `.env` lên GitHub.
4. Hai Edge Functions **phải được triển khai lên Supabase Dashboard riêng**, GitHub Pages không chạy được chúng:
   - `admin-manage-user` (`Verify JWT = ON`)
   - `teacher-access` (`Verify JWT = OFF`, nhưng hành động xác minh đã tự xác thực JWT).
5. Giữ các schema cũ; **không chạy lại** SQL tạo bảng. Chỉ sau khi sao lưu và hiểu rõ thay đổi mới áp dụng `VA_LOI_TOOLS_AN_TOAN.sql`, `VA_BAO_MAT_TAO_TAI_KHOAN.sql` và cân nhắc `VA_RANG_BUOC_MA_GIAO_VIEN_TUY_CHON.sql`.

## Kiểm thử mã nguồn

- `node --check app.js` và tương tự các tệp JavaScript khác.
- TypeScript: tệp Edge Functions đã kiểm tra bằng `tsc` với khai báo kiểu ngoại tuyến trong `tests/edge-types.d.ts` (không thay việc chạy Deno thực tế).
- Test giao diện giả lập: `python tests/test_ui.py` (cần Playwright và Chromium).
- `HUONG_DAN_KIEM_THU.md`: mô tả các lỗi đã sửa và bài thử.

**Giới hạn:** Đã kiểm thử mã nguồn và giao diện giả lập nhưng **chưa được xác thực end-to-end trên Supabase thật của người dùng**. Không thể cam kết không còn bất cứ lỗi nào trước khi chạy bài thử thật cả ba vai trò. Không có thay đổi nào tự động đưa lên GitHub hoặc triển khai vào Supabase.
