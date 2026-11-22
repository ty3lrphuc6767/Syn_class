# SỬA NÚT ĐĂNG XUẤT — OPTIFINE QUANTUESE

## Cập nhật nhanh

Nếu đã upload bộ `OPTIFINE_QUANTUESE_FULL_20261122.zip` lên GitHub, chỉ cần **thay hai file tại thư mục gốc của repository**:

- `app.js`
- `styles.css`

Có thể thay bằng toàn bộ ZIP mới nếu chưa upload bản cũ. Giữ nguyên các thư mục `assets`, `supabase/functions`. Không chạy SQL và không cần deploy Edge Functions lần nữa.

## Lỗi và thay đổi

- Trước đây desktop chỉ có biểu tượng `↪` nhỏ; mobile ẩn `.sidebar-bottom` nên không thể thấy nút.
- Giờ có nút **Đăng xuất** ở góc trên bên phải cho Admin, giáo viên và học sinh, nhìn rõ trên desktop/mobile.
- Nút ở thanh bên desktop cũng hiện chữ Đăng xuất.
- Khi click, các nút đăng xuất bị khóa tạm để ngăn click kép; nếu Supabase báo lỗi, nút bật lại và hiển thị lỗi.

## Kiểm thử

Mỗi vai trò: đăng nhập → thấy nút Đăng xuất góc trên → click → quay lại trang chủ. Thử lại trên điện thoại hoặc cửa sổ hẹp.
