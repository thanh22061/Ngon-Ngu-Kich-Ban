# Thiết kế: Gia cố bảo mật Auth (Google OAuth, google-config, rate limit)

**Ngày:** 2026-12-11
**Phạm vi:** Backend Express + cấu hình npm, không đổi UI/API shape.

## 1. Mục tiêu & lý do

Ba lỗ hổng đã phát hiện khi rà soát dự án:

1. `googleLogin` chỉ base64-decode payload của Google ID token, **không verify chữ ký** → kẻ tấn công có thể giả email và chiếm tài khoản.
2. `POST /api/v1/auth/google-config` không yêu cầu đăng nhập, ghi trực tiếp vào `.env` → bất kỳ ai cũng đổi được Google Client ID.
3. Các endpoint đăng nhập/OTP không có rate limit → brute force mật khẩu/OTP.

Mục tiêu: đóng các lỗ hổng trên mà không thay đổi hành vi hợp lệ hiện tại.

## 2. Goals

- Verify Google ID token bằng thư viện chính thức: chữ ký, `iss`, `exp`, `aud`.
- Chỉ `ADMIN` được đổi Google Client ID.
- Giới hạn số request cho login, Google login và các endpoint 2FA.
- Có test tự động cho cả ba thay đổi.
- Thêm script `npm test`.

## 3. Non-goals

- Không chuyển JWT khỏi `localStorage` (rủi ro XSS được ghi nhận riêng).
- Không refactor `passwordVault` (chỉ dùng demo, file đã gitignore).
- Không đổi response shape của API hay UI.
- Không thêm CSRF, session store, hay multi-instance rate-limit store.

## 4. Ràng buộc

- CommonJS, Node 24, test bằng `node:test`.
- Giữ luồng fallback frontend (`public/js/api.js`) hoạt động: các endpoint và payload không đổi.
- `GOOGLE_CLIENT_ID` lấy từ `src/config/environment.js`.
- Test hiện có phải tiếp tục pass.

## 5. Phương án đã chọn

| Vấn đề | Phương án | Lý do |
|---|---|---|
| Google token | `google-auth-library` (`OAuth2Client.verifyIdToken`) | Chuẩn chính thức, verify đủ chữ ký/iss/exp/aud, ít code |
| Rate limit | `express-rate-limit` | Thư viện chuẩn, cấu hình nhanh, có header chuẩn |
| google-config | `authenticate` + `authorize('ADMIN')` | Chỉ quản trị viên được đổi cấu hình |

Các phương án bị loại: gọi `tokeninfo` (thêm round-trip, phụ thuộc rate limit Google), tự verify JWKS (nhiều code, không lợi hơn), rate-limit tự viết (không cần thiết khi đã thêm dependency).

## 6. Thiết kế chi tiết

### 6.1. `src/utils/googleAuth.js` (mới)

```js
const { OAuth2Client } = require('google-auth-library');
const ApiError = require('./apiError');

async function verifyGoogleIdToken(credential, deps = {}) {
  const clientId = deps.clientId ?? process.env.GOOGLE_CLIENT_ID ?? '';
  if (!clientId) throw ApiError.badRequest('Chưa cấu hình Google Client ID');
  if (!credential || typeof credential !== 'string') {
    throw ApiError.badRequest('Thiếu Google ID token');
  }

  const client = deps.client || new OAuth2Client(clientId);
  let payload;
  try {
    const ticket = await client.verifyIdToken({ idToken: credential, audience: clientId });
    payload = ticket.getPayload();
  } catch (_) {
    throw ApiError.unauthorized('Google ID token không hợp lệ hoặc đã hết hạn');
  }

  if (!payload || payload.email_verified !== true || !payload.email) {
    throw ApiError.unauthorized('Tài khoản Google chưa xác thực email');
  }

  return {
    email: payload.email,
    fullName: payload.name,
    avatar: payload.picture,
  };
}

module.exports = { verifyGoogleIdToken };
```

- `deps` cho phép test inject `client` giả và `clientId`.
- `googleLogin` gọi util này thay cho đoạn decode base64 thủ công.
- Nhánh `accessToken` (gọi `userinfo`) giữ nguyên vì đã xác thực với Google.
- Nếu token không hợp lệ → 401; thiếu cấu hình → 400.

### 6.2. `src/middleware/rateLimit.middleware.js` (mới)

```js
const rateLimit = require('express-rate-limit');

function createLimiter({ windowMs, max, message }) {
  return rateLimit({
    windowMs,
    max,
    standardHeaders: true,
    legacyHeaders: false,
    message: { success: false, statusCode: 429, message },
  });
}

const authLimiter = createLimiter({
  windowMs: 15 * 60 * 1000,
  max: 30,
  message: 'Quá nhiều lần đăng nhập, vui lòng thử lại sau 15 phút',
});

const otpLimiter = createLimiter({
  windowMs: 15 * 60 * 1000,
  max: 20,
  message: 'Quá nhiều yêu cầu OTP, vui lòng thử lại sau 15 phút',
});

module.exports = { authLimiter, otpLimiter, createLimiter };
```

Áp dụng trong `src/routes/auth.routes.js`:

- `POST /login`, `POST /google` → `authLimiter`
- `POST /2fa/verify-login`, `POST /2fa/resend-login`, `POST /2fa/enable/request` → `otpLimiter`

`createLimiter` được export để test khởi tạo limiter với `max` nhỏ.

### 6.3. Bảo vệ `google-config`

```js
const authorize = require('../middleware/role.middleware');
router.post('/google-config', authenticate, authorize('ADMIN'), saveGoogleConfig);
```

`GET /google-config` vẫn public (Client ID vốn công khai).

### 6.4. `package.json`

- Thêm dependency: `google-auth-library`, `express-rate-limit`.
- Thêm script: `"test": "node --test tests/*.test.js"`.

## 7. Kiểm thử (TDD)

1. `tests/googleAuth.test.js`
   - Client giả trả payload hợp lệ → trả email/tên/avatar.
   - Thiếu `clientId` → 400.
   - `verifyIdToken` throw → 401.
   - `email_verified !== true` → 401.
2. `tests/authSecurity.test.js`
   - `googleLogin` từ chối credential giả khi chưa cấu hình Client ID → 400, không tạo user.
   - `POST /google-config` không token → 401; CUSTOMER → 403; ADMIN body sai → 400; ADMIN hợp lệ → 200.
3. `tests/rateLimit.test.js`
   - `createLimiter` với `max: 2` → request thứ 3 trả 429.
   - `POST /auth/login` bằng app thật → 30 request đầu 401, request thứ 31 trả 429.
4. Chạy lại toàn bộ `npm test` — kỳ vọng tất cả pass.

## 8. Rủi ro & giảm thiểu

- `google-auth-library` cần mạng để tải JWKS lần đầu; nếu lỗi mạng → trả 401 và log. Chấp nhận được vì Google login vốn cần mạng.
- Rate limit in-memory mặc định của `express-rate-limit`: đủ cho demo một instance; ghi chú để nâng cấp store nếu deploy nhiều instance.
- Test e2e hiện có không bị ảnh hưởng vì limit đặt cao hơn số request test.

## 9. Bổ sung sau final review (2026-12-11)

Final review phát hiện `googleLogin` vẫn tin `email` từ body khi không có
`credential`, và nhánh `accessToken` bị bỏ qua nếu body có email. Đã siết lại:

- `src/utils/googleAuth.js` thêm `verifyGoogleAccessToken(accessToken, deps)`
  (gọi `oauth2/v3/userinfo`, yêu cầu `response.ok` và `email_verified === true`)
  và `resolveGoogleIdentity({ credential, accessToken }, deps)` — chỉ trả danh tính
  đã xác thực, không nhận `email` từ body.
- `googleLogin` chỉ dùng `profile.email` do Google trả về; thiếu cả credential lẫn
  accessToken → 400; token sai → 401; không tạo user từ email tự khai.
- Thêm `src/config/trustProxy.js` + env `TRUST_PROXY` (mặc định `false`) để cấu hình
  số hop proxy cho rate limit, tránh vừa khóa toàn bộ user vừa bị spoof
  `X-Forwarded-For`.
- `express-rate-limit` dùng option `limit` thay cho `max` (đã deprecated).
- Bổ sung test: `{ email }` đơn thuần, credential rỗng/không phải chuỗi, accessToken
  giả, accessToken hợp lệ ghi đè body email, và `parseTrustProxy`.
