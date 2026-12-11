# Thiết kế tính năng Xác thực 2 lớp (2FA) qua Email OTP

**Ngày:** 2026-12-11
**Nhánh:** `feature/update-project`
**Quy mô:** Thay đổi vừa (bổ sung xác thực 2FA trên tầng DB, Auth API, Email utility và Frontend UI)

---

## 1. Mục tiêu & Lý do
Bổ sung xác thực 2 lớp (2FA) qua mã OTP gửi về Email nhằm tăng cường bảo mật cho tài khoản người dùng khi đăng nhập vào SportZone, đồng thời đảm bảo trải nghiệm demo/chấm bài luôn thông suốt kể cả khi chưa cấu hình SMTP hoặc chưa kết nối SQL Server.

- **Mục tiêu (Goals):**
  - Người dùng có thể tự **Bật / Tắt 2FA qua Email** trong modal *Hồ Sơ Cá Nhân & Bảo Mật*.
  - Khi bật 2FA, đăng nhập bằng Email + Mật khẩu sẽ yêu cầu nhập mã OTP 6 số (hiệu lực 5 phút, tối đa 5 lần nhập sai, cho phép gửi lại sau 60 giây) trước khi cấp JWT chính thức.
  - Hỗ trợ gửi email thật qua SMTP (`nodemailer`) và hoạt động đồng nhất ở chế độ Demo Fallback (`public/js/api.js`).
- **Ngoài phạm vi (Non-goals):**
  - Không ép buộc bật sẵn 2FA cho các tài khoản demo mặc định (giữ nút đăng nhập nhanh 1-click hoạt động bình thường trừ khi người dùng chủ động bật 2FA cho tài khoản đó).
  - Không triển khai TOTP Authenticator app hay SMS OTP trong phạm vi lần này.
- **Điều cần tránh (Anti-goals):**
  - Không cấp JWT đăng nhập trước khi xác minh OTP thành công.
  - Không để lỗi thiếu cấu hình SMTP làm kẹt luồng đăng nhập trong môi trường dev/demo.

---

## 2. Ràng buộc kỹ thuật
- Tầng truy cập SQL Server tại `src/config/db.js` dùng `COLUMN_MAPS` và `sqlcmd`; cần đồng bộ thêm các cột 2FA vào `prisma/schema.prisma`, `prisma/sportzone_sqlserver.sql`, `COLUMN_MAPS.users` và tự động bổ sung cột (`ALTER TABLE`) khi `$connect()` nếu database `sportzone_db` đã được tạo từ trước.
- Sinh OTP bằng `crypto.randomInt` và lưu bản băm SHA-256 trong DB (không lưu OTP dạng văn bản thuần).
- Dùng JWT tạm (`purpose: '2fa_pending'`, hết hạn 5 phút) làm cầu nối giữa bước 1 (Email + Password) và bước 2 (Verify OTP).

---

## 3. Phương án lựa chọn (Approaches)
1. **Hướng 1 — `nodemailer` (SMTP thật) + Dev/Demo Fallback (Đã chọn):**
   - Nếu `.env` có cấu hình `SMTP_HOST`, `SMTP_USER`, `SMTP_PASS`, gửi email HTML chứa OTP qua SMTP.
   - Nếu chưa cấu hình SMTP (hoặc ở chế độ Demo Fallback của `api.js`), ghi log OTP trên server và trả về `devOtp` (chỉ khi `NODE_ENV !== 'production'` và chưa cấu hình SMTP) để UI hiển thị hộp xem trước mã OTP phục vụ test/demo.
   - *Đánh đổi:* Thêm 1 dependency `nodemailer`; đáp ứng cả môi trường thật lẫn demo offline.
2. **Hướng 2 — Chỉ SMTP thuần (Không chọn):**
   - Bắt buộc cấu hình SMTP; gây gián đoạn khi chạy thử ở môi trường không có tài khoản SMTP.

---

## 4. Thiết kế chi tiết

### 4.1. Cơ sở dữ liệu (`users`)
Bổ sung 5 cột vào bảng `users`:
- `two_factor_enabled` (`BIT` / `Boolean`, mặc định `false`)
- `two_factor_otp_hash` (`VARCHAR(255)` / `String?`)
- `two_factor_otp_expires` (`DATETIME2` / `DateTime?`)
- `two_factor_otp_attempts` (`INT` / `Int`, mặc định `0`)
- `two_factor_otp_sent_at` (`DATETIME2` / `DateTime?`)

### 4.2. Backend (`src/utils/mailer.js`, `src/controllers/auth.controller.js`, `src/routes/auth.routes.js`)
- **`src/utils/mailer.js`**: Khởi tạo transporter `nodemailer` nếu đủ biến SMTP trong `src/config/environment.js`; ngược lại dùng chế độ `DEV_PREVIEW`.
- **Luồng đăng nhập 2FA**:
  - `POST /api/v1/auth/login`: Sau khi xác thực email + mật khẩu, nếu `user.twoFactorEnabled === true`, sinh OTP 6 số, lưu hash + thời hạn 5 phút, gửi OTP qua email và trả `{ requiresTwoFactor: true, tempToken, emailMasked, deliveryMode, devOtp? }` (không trả JWT đăng nhập).
  - `POST /api/v1/auth/2fa/verify-login`: Nhận `{ tempToken, otp }`, xác minh `tempToken` (`purpose === '2fa_pending'`), kiểm tra hạn và số lần thử (tối đa 5 lần), khớp hash OTP -> xóa state OTP và trả `{ user, token }`.
  - `POST /api/v1/auth/2fa/resend-login`: Nhận `{ tempToken }`, kiểm tra cooldown 60 giây, sinh và gửi lại OTP mới.
- **Luồng quản lý 2FA trong tài khoản (cần `authenticate`)**:
  - `POST /api/v1/auth/2fa/enable/request`: Gửi OTP xác nhận đến email hiện tại.
  - `POST /api/v1/auth/2fa/enable/confirm`: Xác minh OTP -> bật `twoFactorEnabled = true` và xóa state OTP.
  - `POST /api/v1/auth/2fa/disable`: Xác nhận mật khẩu hiện tại -> tắt `twoFactorEnabled = false` và xóa state OTP.
- Trả kèm `twoFactorEnabled` trong thông tin `user` ở `/auth/login`, `/auth/register`, `/auth/google`, `/auth/me`, `/auth/profile`.

### 4.3. Frontend (`public/js/app.js`, `public/js/api.js`)
- **`public/js/app.js`**:
  - Cập nhật `submitLogin()`: khi nhận `requiresTwoFactor: true`, hiển thị màn hình nhập OTP 6 số ngay trong modal đăng nhập (kèm nút *Gửi lại mã* có đếm ngược 60s và banner xem trước OTP nếu ở chế độ `DEV_PREVIEW` / demo fallback).
  - Cập nhật `openProfileModal()`: thêm mục **3. Xác thực 2 lớp (2FA qua Email)** cho phép bật (qua 2 bước gửi & nhập mã xác nhận) hoặc tắt (xác nhận mật khẩu).
- **`public/js/api.js`**: Bổ sung xử lý tương đương cho toàn bộ endpoint `/auth/2fa/*` và trường `twoFactorEnabled` trong `handleFallback()`.

---

## 5. Phần để lại cho bước lập kế hoạch & triển khai
- Cài đặt `nodemailer`, cập nhật `.env.example`.
- Chia nhỏ các bước triển khai kèm test tự động kiểm tra luồng OTP (tạo, hết hạn, sai quá 5 lần, resend cooldown, bật/tắt 2FA) và chạy kiểm chứng thực tế trước khi hoàn tất.
