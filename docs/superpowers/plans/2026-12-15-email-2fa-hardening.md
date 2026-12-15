# Email OTP 2FA, Refresh Token & Backup Codes Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Sửa lỗi luồng login/register không tôn trọng `twoFactorEnabled`, tách middleware `verify2FAToken`, bổ sung access/refresh token rotation, 8 backup codes dùng 1 lần, tắt 2FA yêu cầu password + OTP/backup code, và cập nhật frontend SPA.

**Architecture:** Mở rộng `src/utils/twoFactor.js` làm trung tâm cho OTP, backup codes (bcryptjs) và token helpers; tách `verify2FAToken` trong `src/middleware/auth.middleware.js`; bổ sung validator trong `src/validators/auth.validator.js`; cập nhật `src/controllers/auth.controller.js`, `src/routes/auth.routes.js`, `src/config/migrations.js`, `src/config/db.js`, `prisma/schema.prisma`, `.env.example`, và frontend `public/js/api.js` + `public/js/app.js`.

**Tech Stack:** Node.js, Express, CommonJS, `jsonwebtoken`, `bcryptjs`, `crypto`, `express-rate-limit`, `node:test`, SQL Server (`SqlServerBridge`), Vanilla JS SPA.

**Spec:** `docs/superpowers/specs/2026-12-15-email-2fa-hardening-design.md`

## Global Constraints
- Không dùng Prisma Client hay `prisma migrate`; migration SQL trong `src/config/migrations.js` phải idempotent.
- Giữ tương thích ngược `token` (= `accessToken`) và `requiresTwoFactor` (= `requires2FA`).
- Không bao giờ trả `password`, `twoFactorOtpHash`, `twoFactorBackupCodes`, `refreshTokenHash` trong response.
- Toàn bộ test chạy qua `npm test` (`node --test tests/*.test.js`), viết test fail trước khi code (TDD).

## Review Focus
- Dùng `tempToken` để gọi endpoint cần `authenticate` hoặc dùng `accessToken`/`refreshToken` để gọi `verify2FAToken` đều phải bị chặn 401.
- Backup code dùng lại lần 2 phải bị từ chối; nhập sai backup code nhiều lần phải tính vào giới hạn thử sai (429).
- Refresh token cũ sau khi đã rotate hoặc sau khi logout/đổi mật khẩu phải bị từ chối 401.
- User có `twoFactorEnabled = false` phải đăng nhập thẳng được cả Email và Google; không bị ép nhập OTP.
- Tắt 2FA thiếu mật khẩu hoặc sai OTP/backup code phải bị từ chối và không tắt 2FA.

---

### Task 1: Migration SQL, DB Mapping & Environment Config
**Files:**
- Modify: `src/config/migrations.js`, `src/config/db.js`, `src/config/environment.js`, `prisma/schema.prisma`, `.env.example`
- Test: `tests/db2fa.test.js`

- [ ] **Step 1:** Cập nhật `tests/db2fa.test.js` kiểm tra cột `two_factor_backup_codes`, `refresh_token_hash` trong `TWO_FACTOR_COLUMNS_SQL` và `COLUMN_MAPS.users`.
- [ ] **Step 2:** Chạy `node --test tests/db2fa.test.js` xác nhận FAIL.
- [ ] **Step 3:** Bổ sung 2 cột idempotent vào `src/config/migrations.js`, map vào `src/config/db.js`, thêm env `JWT_ACCESS_EXPIRES_IN`, `JWT_REFRESH_SECRET`, `JWT_REFRESH_EXPIRES_IN` vào `src/config/environment.js` và `.env.example`, cập nhật `prisma/schema.prisma`.
- [ ] **Step 4:** Chạy `node --test tests/db2fa.test.js` xác nhận PASS.

### Task 2: Token Helpers & Backup Codes (`src/utils/twoFactor.js`)
**Files:**
- Modify: `src/utils/twoFactor.js`
- Test: `tests/twoFactor.test.js`

- [ ] **Step 1:** Viết test fail trong `tests/twoFactor.test.js` cho: `signAccessToken`, `signRefreshToken`, `verifyRefreshToken`, `hashToken`, `signPendingToken` có `scope: '2fa_pending'`, `generateBackupCodes(8)` + `consumeBackupCode` (đúng đánh dấu `used: true`, dùng lại lần 2 fail, format không phân biệt hoa thường / dấu `-`).
- [ ] **Step 2:** Chạy `node --test tests/twoFactor.test.js` xác nhận FAIL.
- [ ] **Step 3:** Triển khai các hàm trên trong `src/utils/twoFactor.js` (dùng `bcryptjs` hash backup code, `crypto` cho SHA-256 token hash và `timingSafeEqual`).
- [ ] **Step 4:** Chạy `node --test tests/twoFactor.test.js` xác nhận PASS.

### Task 3: Middleware `verify2FAToken`, `authenticate` & Validators
**Files:**
- Modify: `src/middleware/auth.middleware.js`, `src/validators/auth.validator.js`
- Test: `tests/auth2fa.controller.test.js`

- [ ] **Step 1:** Viết test fail cho `authenticate` (từ chối `tempToken` và `refreshToken`) và `verify2FAToken` (chấp nhận `tempToken` từ header Bearer hoặc body, từ chối `accessToken` và `refreshToken`).
- [ ] **Step 2:** Chạy test xác nhận FAIL.
- [ ] **Step 3:** Cập nhật `authenticate` và thêm `verify2FAToken` trong `src/middleware/auth.middleware.js`; bổ sung `validateVerifyTwoFactor`, `validateOtpCode`, `validateDisableTwoFactor`, `validateRefreshToken` trong `src/validators/auth.validator.js`.
- [ ] **Step 4:** Chạy test xác nhận PASS.

### Task 4: Auth Controller & Routes (Login, Register, Refresh, Logout, 2FA + Backup Codes)
**Files:**
- Modify: `src/controllers/auth.controller.js`, `src/routes/auth.routes.js`
- Test: `tests/auth2fa.controller.test.js`, `tests/auth2fa.e2e.test.js`, `tests/authSecurity.test.js`

- [ ] **Step 1:** Viết/cập nhật test fail trong `tests/auth2fa.controller.test.js` và `tests/auth2fa.e2e.test.js` cho:
  - `register` tạo user `twoFactorEnabled: false` và trả `accessToken` + `refreshToken`.
  - `login` & `googleLogin`: `twoFactorEnabled: false` trả token ngay; `twoFactorEnabled: true` trả `requires2FA: true`, `tempToken`.
  - `enable/confirm` trả 8 `backupCodes` (hash lưu DB, không lộ trong `/me`).
  - `verify-login` bằng OTP 6 số và bằng backup code (dùng 1 lần, lần 2 bị từ chối).
  - `disable/request` + `disable` bắt buộc password + (OTP hoặc backup code).
  - `/auth/refresh` rotation & `/auth/logout` revoke.
- [ ] **Step 2:** Chạy test xác nhận FAIL.
- [ ] **Step 3:** Cập nhật `src/controllers/auth.controller.js` và `src/routes/auth.routes.js`.
- [ ] **Step 4:** Chạy `node --test tests/auth2fa.controller.test.js tests/auth2fa.e2e.test.js tests/authSecurity.test.js` xác nhận PASS.

### Task 5: Frontend SPA (Login 2 bước, Backup Codes, Disable 2FA, Auto Refresh) & Fallback
**Files:**
- Modify: `public/js/api.js`, `public/js/app.js`
- Test: `tests/fallback2fa.test.js`

- [ ] **Step 1:** Cập nhật `tests/fallback2fa.test.js` kiểm tra luồng fallback mới (`twoFactorEnabled: false` đăng nhập thẳng, bật 2FA sinh backup codes, verify bằng backup code, disable cần password + code, refresh token).
- [ ] **Step 2:** Chạy `node --test tests/fallback2fa.test.js` xác nhận FAIL.
- [ ] **Step 3:** Cập nhật `public/js/api.js` (refresh token tự động khi 401 + fallback 2FA mới) và `public/js/app.js` (UI nhập OTP / Backup Code, loading/error, modal hiển thị 8 Backup Codes 1 lần, tắt 2FA 2 bước).
- [ ] **Step 4:** Chạy `node --test tests/fallback2fa.test.js` xác nhận PASS.

### Task 6: Verification & Code Review
- [ ] Chạy toàn bộ `npm test`, xác nhận 100% pass.
- [ ] Grep rà soát trùng lặp code, kiểm tra không lộ secret/hash, cập nhật `.env.example` / `README.md` nếu cần.
- [ ] Review toàn bộ `git diff` kiểm tra lỗ hổng bảo mật.
