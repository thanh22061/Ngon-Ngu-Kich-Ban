# Thiết kế: Hoàn thiện 2FA Email OTP, Refresh Token & Backup Codes

Ngày: 2026-12-15

## 1. Mục tiêu & Nguyên nhân gốc
- **Nguyên nhân gốc phát hiện qua systematic-debugging**:
  - `login` và `googleLogin` trong `src/controllers/auth.controller.js` luôn gọi `respondWithTwoFactorChallenge` bất kể `user.twoFactorEnabled` là `false`.
  - `register` đang đặt `twoFactorEnabled: true` mặc định và không cấp token ngay.
  - Hệ thống mới chỉ có 1 access token (chưa có refresh token rotation), chưa có middleware `verify2FAToken` tách biệt, chưa có backup codes dùng 1 lần, và tắt 2FA mới chỉ kiểm tra mật khẩu.
- **Mục tiêu**:
  - Giữ cơ chế **Email OTP 2FA**, sửa triệt để luồng tôn trọng `twoFactorEnabled`.
  - Tách biệt hoàn toàn 3 loại JWT: `accessToken` (`tokenType: 'access'`), `refreshToken` (`tokenType: 'refresh'`, lưu SHA-256 hash trong DB, hỗ trợ rotation/revoke), và `tempToken` (`scope: '2fa_pending'`, hạn 5 phút) xác thực qua middleware riêng `verify2FAToken`.
  - Bổ sung **8 backup codes** (hash bằng `bcryptjs`, chỉ trả plaintext 1 lần duy nhất khi bật 2FA, dùng 1 lần rồi đánh dấu đã dùng).
  - Bắt buộc **password + (OTP hoặc backup code)** khi tắt 2FA.
  - Cập nhật frontend SPA Vanilla JS (login 2 bước có chuyển sang backup code, hộp thoại hiển thị backup codes 1 lần, tắt 2FA 2 bước, tự refresh token khi 401).

## 2. Ràng buộc dự án
- Stack: Node.js/Express (CommonJS), SQL Server qua `SqlServerBridge` (`src/config/db.js`), migration idempotent trong `src/config/migrations.js`, SPA Vanilla JS (`public/`), test bằng `node:test` (`npm test`).
- Không trả các trường nhạy cảm (`password`, `twoFactorOtpHash`, `twoFactorBackupCodes`, `refreshTokenHash`) trong bất kỳ response nào.
- Tương thích ngược trường `token` (= `accessToken`) song song với `accessToken` và `refreshToken`, và trả đồng thời `requires2FA: true` + `requiresTwoFactor: true`.

## 3. Thiết kế chi tiết

### 3.1. Cơ sở dữ liệu
Thêm 2 cột idempotent vào `dbo.users` trong `src/config/migrations.js`, ánh xạ trong `src/config/db.js`, đồng bộ `prisma/schema.prisma`:
- `two_factor_backup_codes NVARCHAR(MAX) NULL` (`twoFactorBackupCodes`): JSON mảng `[{ hash: string, used: boolean }]`.
- `refresh_token_hash VARCHAR(255) NULL` (`refreshTokenHash`): SHA-256 hex của refresh token hiện hành.

### 3.2. Token & Middleware (`src/utils/twoFactor.js`, `src/middleware/auth.middleware.js`)
- `JWT_ACCESS_EXPIRES_IN` (mặc định `15m`), `JWT_REFRESH_SECRET` (mặc định dẫn xuất HMAC từ `JWT_SECRET`), `JWT_REFRESH_EXPIRES_IN` (mặc định `7d`).
- `signAccessToken(userId)` → `{ userId, tokenType: 'access' }`.
- `signRefreshToken(userId)` → `{ userId, tokenType: 'refresh', jti }`; `hashToken(token)` dùng SHA-256.
- `signPendingToken(userId)` → `{ pendingUserId: userId, scope: '2fa_pending', purpose: '2fa_pending' }`, hạn `5m`.
- `authenticate`: chỉ cho qua token hợp lệ có `userId`, KHÔNG phải `scope === '2fa_pending'` và KHÔNG phải `tokenType === 'refresh'`.
- `verify2FAToken`: middleware riêng đọc `tempToken` từ `Authorization: Bearer <token>` hoặc `req.body.tempToken`, kiểm tra `scope === '2fa_pending'` và `pendingUserId`, gắn `req.pendingUserId`; từ chối access/refresh token (401).

### 3.3. Luồng Auth & 2FA
1. `POST /api/v1/auth/register`: tạo user `twoFactorEnabled: false`, cấp `{ user, token, accessToken, refreshToken }` (201).
2. `POST /api/v1/auth/login` & `POST /api/v1/auth/google`:
   - `twoFactorEnabled === false` → cấp `{ user, token, accessToken, refreshToken }`.
   - `twoFactorEnabled === true` → gửi Email OTP, trả `{ requires2FA: true, requiresTwoFactor: true, tempToken, emailMasked, deliveryMode, ...(devOtp) }`.
3. `POST /api/v1/auth/2fa/verify-login` (`otpLimiter`, `verify2FAToken`, `validateVerifyTwoFactor`):
   - Nhận `otp`/`code` (6 chữ số) hoặc `backupCode` (8 ký tự hex dạng `XXXX-XXXX` hoặc không có gạch nối).
   - Xác thực OTP hoặc backup code chưa dùng; nếu dùng backup code → đánh dấu `used: true` và lưu lại DB.
   - Nhập sai 5 lần liên tiếp → xóa OTP hiện tại, trả 429.
   - Thành công → cấp `{ user, token, accessToken, refreshToken }`.
4. `POST /api/v1/auth/2fa/resend-login` (`otpLimiter`, `verify2FAToken`): gửi lại Email OTP với cooldown 60s.
5. `POST /api/v1/auth/2fa/enable/request` (`otpLimiter`, `authenticate`): gửi Email OTP xác nhận bật 2FA.
6. `POST /api/v1/auth/2fa/enable/confirm` (`otpLimiter`, `authenticate`, `validateOtpCode`): xác thực OTP → bật `twoFactorEnabled = true`, sinh 8 backup codes, lưu hash vào DB, trả `{ user, backupCodes }` (hiển thị 1 lần duy nhất).
7. `POST /api/v1/auth/2fa/disable/request` (`otpLimiter`, `authenticate`): gửi Email OTP xác nhận tắt 2FA (yêu cầu đang bật 2FA).
8. `POST /api/v1/auth/2fa/disable` (`otpLimiter`, `authenticate`, `validateDisableTwoFactor`): bắt buộc `password` + (`otp`/`code` hoặc `backupCode`) → tắt `twoFactorEnabled = false`, xóa sạch OTP state và `twoFactorBackupCodes`.
9. `POST /api/v1/auth/refresh` (`authLimiter`, `validateRefreshToken`): xác thực `refreshToken` + khớp `refreshTokenHash` (timingSafeEqual) → rotate hash, trả cặp `{ token, accessToken, refreshToken }` mới.
10. `POST /api/v1/auth/logout` (`authenticate`): xóa `refreshTokenHash = null`.

### 3.4. Frontend (`public/js/api.js`, `public/js/app.js`)
- Lưu `sz_refresh_token` cùng `sz_token`; khi API trả 401 (không phải endpoint auth), tự động gọi `/auth/refresh` 1 lần rồi thử lại request; thất bại mới xóa phiên.
- Modal xác thực bước 2 khi đăng nhập: nhập OTP 6 số hoặc chuyển sang nhập Backup Code, có trạng thái loading & lỗi rõ ràng.
- Mục Bảo mật 2FA trong Hồ sơ:
  - Khi bật thành công: hiện modal/khung hiển thị 8 Backup Codes 1 lần kèm nút sao chép.
  - Khi tắt 2FA: nút gửi mã OTP xác nhận về email + ô nhập mật khẩu hiện tại + ô nhập OTP hoặc Backup Code.
- Đồng bộ mock fallback trong `public/js/api.js`.
