# OPTIFINE QUANTUESE — Báo cáo sửa lỗi & kiểm thử (22/11/2026)

## 1. Đã sửa trên frontend

1. Đổi tên thương hiệu **hiển thị** trên trang chủ, đăng nhập, workspace, footer, breadcrumb, metadata và tên bản sao lưu thành `OPTIFINE QUANTUESE`; thay các khẩu hiệu chứa `Learn/Learning` (giữ tên kỹ thuật backend).
2. Bổ sung liên kết **Đăng ký giáo viên bằng mã** trên trang đăng nhập giáo viên (trước đây chỉ tồn tại event handler).
3. Bổ sung thực sự các form **Nộp bài** và **Chấm bài** (mã nguồn cũ có nút nhưng thiếu hẳn nội dung modal); hiển thị câu trả lời, tệp đã nộp, điểm và phản hồi.
4. Giữ lại tệp đính kèm khi học sinh cập nhật câu trả lời mà không tải tệp khác; giới hạn chọn tệp 4 MB; chặn sửa bài đã chấm.
5. Nối chức năng Xem bài nộp theo bài tập; lọc **trạng thái bài tập** và **trạng thái bài nộp**.
6. Nối nút Xóa tiết học, Xóa bài tập, Xóa tài khoản với cảnh báo và kiểm tra quyền; chặn xóa bài đã có bài nộp, chặn xóa tài khoản có lịch học/bài tập/bài nộp liên quan.
7. Sửa Admin cấp/thu hồi mã giáo viên và mã chỉ hiển thị nguyên vẹn một lần. Các action được xác nhận từ hai Edge Functions trong repo.
8. Sửa lựa chọn giáo viên thời khóa biểu dùng ID thay vì họ tên (tránh sai giáo viên trùng tên); giáo viên chỉ chọn lớp mình phụ trách.
9. Kiểm tra hạn nộp có giá trị, ô điểm không được để trống; chuẩn hóa trung bình về thang 10 theo điểm tối đa từng bài.
10. Sửa diễn đàn đăng đúng lớp được chọn, chuyển lớp được phép, báo lỗi tải dữ liệu.
11. Sửa tình trạng tài khoản giáo viên cũ để lại UI chọn lớp cho học sinh đăng nhập tiếp trên cùng trình duyệt; reset dữ liệu Tools khi đổi vai trò.
12. Sửa vòng quay có kết quả khớp vị trí kim, Quiz không chấp nhận câu trả lời bỏ trống; vô hiệu hóa nút đánh dấu không làm trước hạn trên giao diện.
13. Đăng xuất không còn báo thành công khi thao tác phía Supabase bị lỗi; giáo viên phải xác minh lại mã khi phiên được khôi phục.
14. Chỉnh cỡ tên thương hiệu ở sidebar/header để giảm tràn khung.

## 2. Kiểm thử đã chạy trong môi trường cô lập

- `node --check`: **5/5** tệp JavaScript hợp lệ cú pháp (`app.js`, `tools.js`, `classroom.js`, `supabase-service.js`, `supabase-config.js`).
- Playwright/Chromium với **Supabase giả lập**: PASS các luồng tạo giao diện và đăng nhập ba vai trò, xác minh mã giáo viên, đăng ký, cấp/thu hồi mã, giới hạn lớp giáo viên, form nộp bài/chấm điểm, kiểm soát xóa có dữ liệu, lọc bài tập/bài nộp, thao tác thêm/xóa thời khóa biểu, diễn đàn đúng lớp, và học sinh không thấy bộ chọn diễn đàn của giáo viên cũ.
- Đã đối chiếu tên action `create-invite`/`revoke-invite` với code `admin-manage-user` trong repo.

**Giới hạn:** Các test trên dùng **mô phỏng**, không gọi API Supabase thật, không xác minh vai trò/mật khẩu thật trên GitHub Pages, không thực thi SQL và không chứng nhận E2E chạy trên dữ liệu thật.

## 3. Checklist kiểm thử thực tế sau khi cập nhật (không dùng tài khoản thật có dữ liệu quan trọng)

### Admin
- Đăng nhập, xem Dashboard, danh sách tài khoản, tạo 1 học sinh **thử nghiệm**, làm mới, đăng xuất.
- Cấp một mã giáo viên với lớp 8/8; xác nhận mã hiện một lần; thu hồi mã thử khác; đăng nhập máy thứ hai kiểm tra.
- Tạo một tiết học mới; thử xóa tiết vừa tạo; thử tạo bài tập; xem danh sách bài nộp và bộ lọc.
- Kiểm tra sơ đồ lớp 8/8: xếp ghế, chức vụ, lưu, mở lại và tải lại máy khác.

### Giáo viên
- Đăng ký từ mã Admin đã cấp; đăng nhập có mật khẩu + mã xác minh. Test sai mã phải bị từ chối.
- Giao bài cho lớp phụ trách; không được giao lớp ngoài quyền; tải lại từ máy khác.
- Mở một bài nộp mới, chấm và lưu điểm; xem lại sau khi làm mới.
- Đăng bài diễn đàn của lớp được phân quyền, không được sang lớp khác.

### Học sinh
- Đăng nhập, xem lịch và bài tập thuộc lớp mình; mở form nộp câu trả lời hoặc file dưới 4 MB.
- Xem điểm/nhận xét sau chấm; không sửa được bài đã chấm; điểm trung bình quy về thang 10.
- Kiểm tra diễn đàn không hiện bộ chọn lớp; xem điểm rèn luyện.
- Làm LuckyQuiz; trước giờ hết hạn giáo viên không được đánh dấu không làm (cần SQL vá nếu server chưa sửa).

## 4. Bổ sung gói hoàn chỉnh

- Đã kèm `supabase/functions/admin-manage-user/index.ts` và `teacher-access/index.ts` để triển khai riêng qua Supabase Dashboard. Hai hàm đã được kiểm tra cú pháp/kiểu TypeScript trong môi trường ngoại tuyến (chưa gọi Supabase thật).
- Thêm trang **Bài nhóm của tôi** cho học sinh: nhóm, thành viên cùng lớp, thời hạn và điểm đã chấm; dữ liệu lấy từ các bảng Group và Classroom roster có RLS.
- Edge Function quản trị từ chối xóa tài khoản còn bài nộp, bài tập, diễn đàn, nhóm, quiz hoặc lịch học; không chỉ dựa vào bộ lọc frontend.
- Bổ sung `VA_BAO_MAT_TAO_TAI_KHOAN.sql` tránh tự đăng ký Student và gán lớp bằng metadata, chỉ tác động tài khoản được tạo sau khi áp dụng.
- Bổ sung favicon SVG, tài liệu triển khai repository mới và bài kiểm thử giao diện tự động (`tests/test_ui.py`).

## 5. Các điểm cần xác nhận trên Supabase thật

- Bảng `teacher_registration_codes`, `classroom_roster`, `classroom_state`, `class_forum_posts`, `lucky_quiz_sessions`, `group_activities`, `profiles.conduct_score` và các RPC có tồn tại trên **đúng project URL** trong `supabase-config.js`.
- Hai Edge Functions đã deploy và đúng cấu hình JWT: `admin-manage-user` và `teacher-access`.
- SQL vá cần sao lưu trước khi chạy; không chạy lại các schema gốc.

Chưa cập nhật GitHub repository công khai; gói ZIP là bản phát hành **để người dùng triển khai**.
