# Kế hoạch triển khai: Làm lại module thanh toán

> **Trạng thái:** Chờ duyệt spec `docs/superpowers/specs/2026-12-13-payment-rewrite.md`. Chưa sửa code ứng dụng.
> **Cách làm:** Làm tuần tự từ dưới lên (shared → DB helper → service → controller → frontend), test trước khi nối tầng trên. Không bỏ qua task test.

**Mục tiêu:** Server là nguồn duy nhất của giá và trạng thái; giữ chỗ 15 phút; chống race bằng guarded update + UNIQUE; VNPay IPN/return verify chữ ký; VietQR/tiền mặt do ADMIN xác nhận; hoàn tiền theo mốc 2 giờ trên số thực trả.

**Kiến trúc:** `shared/pricing.js` + `shared/paymentPolicy.js` dùng chung backend/frontend/mock; `src/services/*` chứa nghiệp vụ; `src/utils/dbHelpers.js` là nơi duy nhất phát câu `UPDATE ... WHERE status`; controller chỉ validate và gọi service; migration idempotent trong `src/config/migrations.js`.

**Công nghệ:** Node 24, Express 4, CommonJS, SQL Server qua `SqlServerBridge`, `node:test`, Vanilla JS UMD.

**Spec:** `docs/superpowers/specs/2026-12-13-payment-rewrite.md`

---

## Global Constraints

- CommonJS backend (`require`/`module.exports`); `shared/*.js` là UMD, chạy được cả Node và `<script>`.
- Không thêm transaction thật; mọi thao tác nhiều bước phải có guard + compensating action.
- Không endpoint nào nhận `amount`, `subtotal`, `discountAmount`, `totalAmount` từ client.
- Số tiền nguyên VND; mọi phép chia/percent dùng `Math.floor`/`Math.round` và có test biên.
- Mọi trạng thái/số giờ/phương thức khai báo trong `shared/paymentPolicy.js`; cấm hard-code chuỗi trạng thái rải rác.
- Mọi migration idempotent; sửa đồng thời `migrations.js`, `prisma/sportzone_sqlserver.sql`, `prisma/schema.prisma`.
- Secret VNPay chỉ từ env; cập nhật `.env.example`, không commit giá trị thật.
- Test command: `npm test` (`node --test tests/*.test.js`). Test cũ phải pass.
- Cuối mỗi task chạy `npm test`; cuối dự án chạy lại toàn bộ + grep chống lặp.

---

## Review Focus (các điểm sẽ bị bắt lỗi khi review)

1. `POST /bookings` không còn đọc bất kỳ số tiền nào từ body; giá lấy từ `getQuote`.
2. Callback VNPay thiếu hash hoặc sai hash phải trả `97`, tuyệt đối không đổi trạng thái.
3. Gọi IPN 2 lần: lần 1 `00`, lần 2 `02`; không tạo thêm notification, không cộng tiền lần 2.
4. Callback đúng chữ ký nhưng sai `vnp_Amount` → `04`, payment vẫn `PENDING`.
5. CUSTOMER gọi `/confirm` hoặc `/refund/confirm` → 403; `/pay` cũ → 404.
6. Hai booking chồng giờ tạo đồng thời: một 200, một 409, DB chỉ có một chuỗi slot.
7. Booking `PENDING` quá 15 phút: `EXPIRED`, slot mở, payment `FAILED`.
8. Hủy cách giờ chơi đúng 2 giờ → hoàn 100%; 1 giờ 59 phút → 0.
9. Không còn `0.3`, `150000`, `orderAmount`, `discountPercent` trong `app.js`/`api.js` ngoài việc gọi shared.
10. Doanh thu = `SUM(paid_amount - refund_amount)`, không dùng `bookings.total_amount`.

---

## Task 0: Chốt baseline và danh sách chỗ cần xóa

**Files:** không sửa.

- [ ] Chạy `npm test`, ghi lại số test pass (hiện tại 47).
- [ ] Chạy các lệnh inventory và lưu kết quả vào mô tả PR/commit message:
  - `grep -rn "0\.3\|150000\|orderAmount\|discountPercent" src public/js shared`
  - `grep -rn "UNPAID\|SUCCESS\|COMPLETED\|REJECTED\|REFUNDED" src public/js prisma`
  - `grep -rn "payments/.*/pay\|create-url\|bookings/.*/status" src public/js`
- [ ] Xác nhận `git status` sạch trước khi bắt đầu.

**Verify:** `npm test` pass; danh sách chỗ xóa khớp spec mục 7.13.

---

## Task 1: `shared/paymentPolicy.js` + test

**Files:**
- Create: `shared/paymentPolicy.js`
- Create: `tests/paymentPolicy.test.js`

**Interfaces:**
- `BOOKING_STATUS = { PENDING, CONFIRMED, CANCELLED, EXPIRED }`
- `PAYMENT_STATUS = { PENDING, PAID, FAILED, REFUND_PENDING, REFUNDED }`
- `PAYMENT_METHOD = { VNPAY, VIETQR, CASH }`
- `HOLD_MINUTES = 15`, `REFUND_MIN_HOURS = 2`
- `BOOKING_TRANSITIONS`, `PAYMENT_TRANSITIONS`
- `canTransitionBooking(from, to) -> boolean`
- `canTransitionPayment(from, to) -> boolean`
- `toGmt7Instant(bookingDate, startTime) -> Date` (UTC instant)
- `hoursUntil(startAt, now = new Date()) -> number`
- `isRefundEligible({ paidAmount, startAt, now }) -> boolean`
- `calculateRefund({ paidAmount, startAt, now }) -> { eligible, refundAmount, reason }`
- `requiresAdminConfirm(method) -> boolean` (VIETQR/CASH true, VNPAY false)
- `isHoldExpired(holdExpiresAt, now) -> boolean`
- `PAYMENT_METHOD_LABELS`, `BOOKING_STATUS_LABELS`, `PAYMENT_STATUS_LABELS` cho UI.

- [ ] **Step 1: Viết test thất bại**

Các case bắt buộc:
- Chỉ 2 role không liên quan; module load được cả `require` và giả lập `window`.
- `PENDING -> CONFIRMED/CANCELLED/EXPIRED` true; `CANCELLED -> CONFIRMED` false.
- `PENDING -> PAID/FAILED` true; `PAID -> REFUNDED` false (phải qua `REFUND_PENDING`); `REFUND_PENDING -> REFUNDED` true.
- `toGmt7Instant('2026-12-14','10:00').toISOString() === '2026-12-14T03:00:00.000Z'` trên mọi TZ của máy chạy test (`process.env.TZ` đổi thử `UTC` và `Asia/Ho_Chi_Minh`).
- Hoàn tiền: `startAt` cách `now` đúng 2 giờ → hoàn đủ; 1h59 → 0; `paidAmount=0` → 0; `paidAmount=132000` → đúng 132000, không phải 440000.
- `isHoldExpired` đúng/sai tại biên.

- [ ] **Step 2: Chạy test, xác nhận đỏ** (`node --test tests/paymentPolicy.test.js`).
- [ ] **Step 3: Viết module UMD**, không import gì từ Node; export qua `module.exports`/`root.SZPaymentPolicy`.
- [ ] **Step 4: Chạy test xanh; chạy `npm test`.**

**Verify:** test biên GMT+7 pass khi đổi `TZ`; không có chuỗi trạng thái nào ngoài module.

---

## Task 2: `shared/pricing.js` + test

**Files:**
- Create: `shared/pricing.js`
- Create: `tests/pricing.test.js`

**Interfaces:**
- `timeToMinutes("HH:mm") -> number`, `minutesToTime(number) -> "HH:mm"`
- `buildSlots(startTime, endTime, stepMinutes = 30) -> [{ startTime, endTime }]`
- `calculatePrice({ priceRules, startTime, endTime, dayOfWeek }) -> { slots, subtotal, durationMinutes }`
- `calculateCouponDiscount({ subtotal, coupon, now }) -> { discountAmount, finalAmount }`
- `PricingError` với `code` (`INVALID_RANGE`, `OUTSIDE_OPEN_HOURS`, `NO_PRICE_RULE`, `NOT_ALIGNED`, `COUPON_EXPIRED`, `COUPON_LIMIT`, `COUPON_MIN_ORDER`).

- [ ] **Step 1: Viết test thất bại**

Case bắt buộc:
- Slot 30 phút: `17:00-19:00` → 4 ô; `17:30-19:00` → 3 ô, tổng 330.000 với rule 17:00-23:30 = 220.000.
- Qua biên: `16:30-17:30` → 150.000 + 220.000 = 370.000 (không phải 300.000).
- Rule có `dayOfWeek`: chỉ áp dụng đúng thứ; sai thứ → `NO_PRICE_RULE`.
- Không có rule → ném `NO_PRICE_RULE`, **không** trả 150.000.
- `05:30-06:00` hợp lệ với venue mở 05:30; `05:00-06:00` → `OUTSIDE_OPEN_HOURS`.
- Giờ lệch 15 phút → `NOT_ALIGNED`; `end <= start` → `INVALID_RANGE`.
- Coupon 10%, max 50.000: subtotal 440.000 → 44.000; subtotal 1.000.000 → 50.000; max null → 100.000.
- Coupon hết hạn/`usedCount >= usageLimit`/dưới `minOrderAmount` → lỗi tương ứng.
- Mọi kết quả là số nguyên.

- [ ] **Step 2: Chạy test đỏ.**
- [ ] **Step 3: Viết module UMD.** Không fallback giá; so sánh giờ qua `timeToMinutes`, không so chuỗi.
- [ ] **Step 4: Chạy test xanh + `npm test`.**

**Verify:** test 17:30 chứng minh lỗi 110.000 đã được sửa; không còn `150000` trong module.

---

## Task 3: `dbHelpers` + raw execute cho bridge

**Files:**
- Modify: `src/config/db.js` (chỉ thêm export raw, không đổi hành vi cũ)
- Create: `src/utils/dbHelpers.js`
- Create: `tests/dbHelpers.test.js`

**Interfaces:**
- `db.executeRaw(sql) -> string` (gắn `runTSQL` vào instance; giữ `runTSQL` nội bộ).
- `db.sqlLiteral(value) -> string` (tái sử dụng hàm có sẵn).
- `updateWhereStatus(table, id, expectedStatuses, data) -> number`:
  - build `UPDATE dbo.[table] SET ... WHERE id = ? AND status IN (...)`;
  - trả `@@ROWCOUNT`; chỉ map cột qua `COLUMN_MAPS`, bỏ `id`;
  - `expectedStatuses` nhận string hoặc array; rỗng → throw.
- `insertOrConflict(table, data) -> id`:
  - chèn 1 dòng, bắt lỗi SQL 2627/2601 → trả `{ conflict: true }` (hoặc ném `ApiError.conflict`).
- `executeBatch(statements) -> string` cho migration/seed/test.

- [ ] **Step 1: Test builder với executor giả** (inject `deps.executeRaw`), kiểm tra:
  - SQL chứa `WHERE [id] = 5 AND [status] IN (N'PENDING', N'PAID')`;
  - trả đúng số từ output `affected\n1`;
  - `data` chứa `Date` → literal đúng;
  - status lạ/rỗng → throw;
  - bảng không có trong `COLUMN_MAPS` → throw.
- [ ] **Step 2: Test `insertOrConflict`** với executor giả ném lỗi chứa `2627` → conflict; lỗi khác → rethrow.
- [ ] **Step 3: Cài đặt; giữ `updateWhereStatus` là nơi duy nhất build guarded update.**
- [ ] **Step 4: `npm test`.**

**Verify:** `grep -rn "UPDATE dbo" src` chỉ còn trong `dbHelpers.js`/migration/seed; service không tự viết SQL update trạng thái.

---

## Task 4: Migration + seed + Prisma schema

**Files:**
- Modify: `src/config/migrations.js`
- Modify: `prisma/sportzone_sqlserver.sql`
- Modify: `prisma/schema.prisma`
- Create: `tests/paymentMigrations.test.js`

**Nội dung:**
- Thêm `PAYMENT_REWRITE_SQL` vào `MIGRATION_STATEMENTS`, gồm:
  - cột bookings: `subtotal_amount`, `discount_amount`, `paid_amount`, `refund_amount`, `hold_expires_at`, `start_at`, `confirmed_at`, `cancelled_at`, `cancelled_by`, `cancel_reason`;
  - cột payments: `payment_code`, `paid_amount`, `refund_amount`, `refunded_at`, `confirmed_by`, `vnp_transaction_no`, `vnp_response_code`, `vnp_bank_code`, `failure_reason`, `raw_response`;
  - bảng `booking_slots`, `payment_events`;
  - index `IX_bookings_status_hold`, `IX_payments_status`, `IX_payment_events_payment`, unique `UQ_payments_code`, `UQ_payment_events_key`;
  - normalize dữ liệu cũ: `UNPAID->PENDING`, `SUCCESS->PAID`, `COMPLETED->CONFIRMED`, `REJECTED->CANCELLED`;
  - backfill `payment_code`, `paid_amount`, `refund_amount`, `hold_expires_at`, `start_at`, `booking_slots`.
- Mỗi câu dùng `IF COL_LENGTH(...) IS NULL` / `IF OBJECT_ID(...) IS NULL` / `IF NOT EXISTS (SELECT 1 FROM sys.indexes ...)`.
- `booking_slots` backfill dùng recursive CTE sinh ô 30 phút; bọc `TRY/CATCH` hoặc `NOT EXISTS` để bỏ qua booking trùng, không làm fail migration.
- Seed SQL: cập nhật CREATE TABLE, thêm cột/bảng, đổi payment demo sang `PAID`, booking demo sang `CONFIRMED`, thêm `payment_code`, `paid_amount`, `booking_slots`.
- `schema.prisma`: thêm cột/bảng tương ứng, comment trạng thái mới.

- [ ] **Step 1: Viết test tĩnh** (giống `roleAccess.test.js`): mọi câu ALTER có guard; có đủ tên cột/bảng; không còn `'SUCCESS'`/`'UNPAID'` trong seed; seed có `payment_code`; `schema.prisma` chứa `booking_slots`/`payment_events`.
- [ ] **Step 2: Chạy test đỏ.**
- [ ] **Step 3: Viết SQL idempotent; chạy thử 2 lần trên DB dev nếu có SQL Server.**
- [ ] **Step 4: `npm test`.**

**Verify:** chạy `runMigrations` 2 lần liên tiếp không lỗi; seed chạy lại không nhân đôi slot; `git diff` chỉ 3 file trên + test.

---

## Task 5: `notificationService` + `couponService` + test

**Files:**
- Create: `src/services/notificationService.js`
- Create: `src/services/couponService.js`
- Create: `tests/couponService.test.js`
- Create: `tests/notificationService.test.js`

**Interfaces:**
- `notify(userId, type, params, deps?) -> Promise<void>`; template tập trung cho: `BOOKING_CREATED`, `BOOKING_CREATED_ADMIN`, `PAYMENT_PAID`, `PAYMENT_FAILED`, `BOOKING_EXPIRED`, `BOOKING_CANCELLED_REFUND`, `BOOKING_CANCELLED_NO_REFUND`, `REFUND_CONFIRMED`, `REFUND_NEEDED`.
- `validateCoupon(code, subtotal, now, deps?) -> coupon` (ném `ApiError` 400/404/409).
- `reserve(couponId, now, deps?) -> boolean` (guarded update `used_count = used_count + 1`).
- `release(couponId, deps?) -> boolean` (guarded `used_count > 0`).

- [ ] **Step 1: Test coupon**
  - Không tồn tại/không active → 404/400;
  - hết hạn/ hết lượt / dưới min → 400;
  - reserve gọi `updateWhereStatus`-tương đương với điều kiện `used_count < usage_limit`, rowcount 0 → false;
  - release không xuống âm.
- [ ] **Step 2: Test notification**
  - Mỗi template render đúng số tiền VND và mã đơn;
  - `notify` không throw khi DB lỗi (best-effort, log warn) trừ khi `strict: true`.
- [ ] **Step 3: Cài đặt; thay toàn bộ `notification.create` thủ công trong booking/payment controller bằng `notify`.**
- [ ] **Step 4: `npm test`.**

**Verify:** `grep -rn "notification.create" src/controllers src/services` chỉ còn trong `notificationService.js`.

---

## Task 6: `bookingService` (quote, create, cancel, expire)

**Files:**
- Create: `src/services/bookingService.js`
- Create: `src/middleware/ensureBookingAccess.js`
- Modify: `src/controllers/booking.controller.js`
- Modify: `src/controllers/venue.controller.js`
- Create: `tests/bookingService.test.js`
- Create: `tests/bookingRoutes.test.js`

**Interfaces:**
- `getQuote({ courtId, bookingDate, startTime, endTime, couponCode, now }, deps?)`
  - load court + priceRules + venue; validate ACTIVE/APPROVED; open/close; future;
  - gọi `calculatePrice`, `validateCoupon`, `calculateCouponDiscount`;
  - trả `{ court, slots, subtotal, discountAmount, totalAmount, coupon, holdMinutes }`.
- `createBooking({ userId, courtId, bookingDate, startTime, endTime, couponCode, paymentMethod, note, customerName, customerPhone }, deps?)`
  - gọi `getQuote`;
  - tạo booking `PENDING`, `holdExpiresAt = now + 15'`, `startAt`, `subtotal/discount/total`;
  - insert `booking_slots` batch; trùng → xóa booking, 409;
  - tạo payment `PENDING`, `payment_code = SZ{id}-1`, `amount = totalAmount`;
  - reserve coupon; fail → xóa booking, 409/400;
  - notify (best-effort);
  - trả booking + payment.
- `cancelBooking(bookingId, actor, reason, deps?)`:
  - access + trạng thái + `calculateRefund`;
  - guard booking, guard payment `PAID -> REFUND_PENDING` nếu refund > 0;
  - release coupon, notify.
- `expireStaleBookings(now, deps?) -> number`.
- `ensureBookingAccess(req, res, next)`.

- [ ] **Step 1: Test quote** (mock DB bằng object thuần):
  - 19:00-21:00 không mã → `totalAmount = 440000`;
  - `17:30-19:00` → `330000`;
  - coupon `CHAOBANMOI` → `396000`;
  - body có `totalAmount`/`discountAmount` giả → **không ảnh hưởng** kết quả (service không đọc).
- [ ] **Step 2: Test create**
  - booking + payment + slots được tạo đúng;
  - `holdExpiresAt` cách `now` 15 phút;
  - slot insert conflict → xóa booking, ném 409, không tạo payment;
  - coupon reserve fail → xóa booking.
- [ ] **Step 3: Test cancel**
  - cách 2h, paid 396.000 → booking CANCELLED, payment REFUND_PENDING, refund 396.000;
  - cách 1h59 → booking CANCELLED, payment PAID, refund 0;
  - booking CANCELLED/EXPIRED → 409;
  - CUSTOMER khác chủ → 403.
- [ ] **Step 4: Test expire**
  - 2 booking PENDING, 1 quá hạn → chỉ booking đó EXPIRED + payment FAILED; gọi lần 2 không đổi gì.
- [ ] **Step 5: Viết service; controller chỉ validate + gọi service.**
- [ ] **Step 6: Sửa `venue.controller.getAvailability` dùng `buildSlots`/`calculatePrice`, trả `holdMinutes`, `isBooked` theo `booking_slots` + booking status.**
- [ ] **Step 7: Thêm route `POST /bookings/quote`, `POST /bookings/:id/cancel` (dùng chung), bỏ `PATCH /bookings/:id/status`; `npm test`.**

**Verify:** `grep -n "h1\|h2\|0\.3\|150000" src/controllers/booking.controller.js src/controllers/venue.controller.js` không còn kết quả nghiệp vụ.

---

## Task 7: `vnpay.js` + `paymentService` + test

**Files:**
- Create: `src/utils/vnpay.js`
- Create: `src/services/paymentService.js`
- Create: `tests/vnpay.test.js`
- Create: `tests/paymentService.test.js`

**Interfaces:**
- `buildPaymentUrl({ amount, txnRef, orderInfo, ipAddr, createdAt, expiresAt, returnUrl, tmnCode, secret, url })`
- `verifySignature(query, secret) -> { valid, data }`
- `createVnpayUrl(bookingId, actor, deps?) -> { paymentUrl, amount, expiresAt }`
- `handleVnpayCallback(query, source, deps?) -> { RspCode, Message, bookingCode? }`
- `markPaid(paymentId, { method, paidAmount, transactionNo, responseCode, bankCode, raw, confirmedBy }, deps?) -> { changed, status, refundPending }`
- `markFailed(paymentId, reason, deps?)`
- `requestRefund(bookingId, refundAmount, deps?)`
- `confirmRefund(paymentId, adminId, deps?)`

**Quy tắc bắt buộc:**
- `verifySignature`: sort key, encode chuẩn VNPay, `timingSafeEqual`; thiếu hash → invalid; sai độ dài → invalid.
- `handleVnpayCallback`:
  - invalid → `97`;
  - không thấy payment/booking → `01`;
  - `vnp_TmnCode` sai → `99`;
  - amount lệch `payment.amount` → `04`, không đổi trạng thái;
  - response/transaction status khác `00` → `markFailed` + trả `00`/`02` theo chuẩn (không set PAID);
  - thành công → `markPaid`, lần đầu `00`, lần sau `02`;
  - idempotency qua `payment_events` (`event_key = txnRef + ':' + vnp_TransactionNo`).
- `markPaid`:
  - guard `PENDING -> PAID` + lưu `paid_amount`, `payment_time`, transaction fields;
  - guard booking `PENDING -> CONFIRMED`; nếu booking `CANCELLED/EXPIRED` → payment `REFUND_PENDING` + refund amount = paid;
  - rowcount 0: đọc lại; nếu đã PAID → trả idempotent, không notify lần 2.
- `createVnpayUrl`: booking `PENDING`, chưa hết hạn; payment `PENDING|FAILED`; `FAILED -> PENDING`; amount từ booking; `vnp_Amount = amount*100`; `vnp_ExpireDate = hold_expires_at`; secret thiếu → 500 cấu hình.

- [ ] **Step 1: Test vnpay util** với secret giả:
  - build URL có đủ tham số, amount ×100, encode đúng;
  - verify URL do chính util tạo → valid;
  - sửa 1 tham số → invalid; bỏ `vnp_SecureHash` → invalid; thêm tham số lạ → invalid.
- [ ] **Step 2: Test service** (mock `db`, `updateWhereStatus` inject):
  - IPN hợp lệ → payment PAID, booking CONFIRMED, notification 1 lần;
  - gọi lặp → `02`, không notification mới;
  - thiếu hash → `97`, không đổi;
  - amount sai → `04`, payment vẫn PENDING;
  - booking EXPIRED → payment PAID rồi REFUND_PENDING, booking vẫn EXPIRED;
  - `createVnpayUrl` booking hết hạn → 410; booking của người khác → 403;
  - refund `REFUND_PENDING -> REFUNDED` guard, lặp → 409.
- [ ] **Step 3: Cài đặt util + service.**
- [ ] **Step 4: `npm test`.**

**Verify:** test “missing hash” và “wrong amount” là test chặn hồi quy cho B4/B5; không còn `'SPORTZONEVNPAYSANDBOXSECRET2026'` trong code.

---

## Task 8: Controller/routes thanh toán + quyền

**Files:**
- Rewrite: `src/controllers/payment.controller.js`
- Modify: `src/routes/payment.routes.js`
- Modify: `src/routes/booking.routes.js`
- Modify: `src/routes/admin.routes.js`
- Modify: `src/controllers/admin.controller.js`
- Modify: `src/config/environment.js`
- Modify: `.env.example`
- Create: `tests/paymentRoutes.test.js`

**Endpoint cuối cùng:**
- `POST /payments/:bookingId/vnpay` — authenticate, chủ đơn.
- `GET /payments/vnpay-ipn` — public.
- `GET /payments/vnpay-return` — public, redirect.
- `POST /payments/:bookingId/confirm` — ADMIN.
- `POST /payments/:bookingId/refund/confirm` — ADMIN.
- `POST /admin/bookings/expire` — ADMIN.
- Xóa `create-url`, `/:bookingId/pay`, `/:bookingId/refund`, `PATCH /bookings/:id/status`, `POST /coupons/apply`.

**Env mới:** `VNP_TMN_CODE`, `VNP_HASH_SECRET`, `VNP_URL`, `VNP_RETURN_URL` (mặc định `${BASE_URL}/api/v1/payments/vnpay-return`), `VNP_IPN_URL` (nếu cần), `VNP_LOCALE=vn`. `.env.example` để trống/placeholder.

- [ ] **Step 1: Test route**
  - CUSTOMER gọi confirm/refund → 403; ADMIN → 200 với mock service;
  - `/pay` cũ → 404;
  - IPN thiếu hash → body `RspCode='97'`, HTTP 200;
  - return URL redirect 302, `Location` chứa `payment=success|failed`;
  - endpoint tạo URL của người khác → 403; booking hết hạn → 410.
- [ ] **Step 2: Viết controller mỏng** (validate body/params → service → `ApiResponse`).
- [ ] **Step 3: Cập nhật `admin.controller` doanh thu**
  - tổng: `SUM(payments.paid_amount - payments.refund_amount)` cho payment có `payment_time`/`paid_amount > 0`;
  - venue: join payments → bookings → courts → venues;
  - mock `api.js` phần admin stats sửa tương ứng.
- [ ] **Step 4: Thêm rate limit cho `/vnpay` và `/vnpay-ipn`; `npm test`.**

**Verify:** `grep -rn "prisma.payment.update\|payment.status = 'PAID'" src/controllers` không còn.

---

## Task 9: Frontend checkout / payment

**Files:**
- Modify: `public/index.html`
- Modify: `public/js/app.js`

- [ ] **Step 1: Nạp shared** `/shared/pricing.js`, `/shared/paymentPolicy.js` trước `api.js`; bump query version.
- [ ] **Step 2: Checkout**
  - Khi chọn/bỏ slot hoặc áp mã: `POST /bookings/quote` (debounce nhẹ), lưu `quote`.
  - Hiển thị `subtotal`, `discountAmount`, `totalAmount`, `holdMinutes`; **xóa** `finalTotal`/`depositAmount` tự tính ở `2921-2972`, `3006-3010`, `3190-3207`.
  - Nút đặt sân gửi đúng dữ liệu hiện có (không gửi tiền); disable khi quote lỗi/hết hạn.
- [ ] **Step 3: VNPay**
  - Xóa `openVNPaySandboxModal` và `confirmVNPayPaid`.
  - `submitFinalBooking` với VNPAY → `POST /payments/:id/vnpay` → `window.location.href = paymentUrl`.
  - Trang load có query `payment=success|failed&code=...` → toast + `navigate('my-bookings')`, đọc trạng thái thật từ `GET /bookings/:id`.
- [ ] **Step 4: VietQR/tiền mặt**
  - Xóa `deposit` (`3359`, `3539`); amount = `quote.totalAmount`/`booking.totalAmount` server trả.
  - Nút “Tôi đã chuyển khoản” gọi endpoint thông báo (có thể `POST /payments/:id/notify-transfer`, thêm vào Task 8) và hiển thị “Chờ ADMIN xác nhận”; không tự set PAID.
  - Đếm ngược `holdExpiresAt` (dùng helper chung); hết hạn → disable, hiển thị 410.
- [ ] **Step 5: Badge/trạng thái**
  - Dùng `SZPaymentPolicy` cho label/màu; bỏ map cứng `PENDING/CONFIRMED/COMPLETED/CANCELLED`.
  - `canPay = payment.status === PENDING && booking.status === PENDING && !holdExpired`.
  - `canCancel = [PENDING, CONFIRMED].includes(booking.status)`.
  - `canReview = booking.status === CONFIRMED && đã qua giờ kết thúc`.
- [ ] **Step 6: Hủy**
  - Hiển thị kết quả `refundAmount`/`eligible` từ server; bỏ câu “sẽ hoàn cọc” chung chung.
- [ ] **Step 7: ADMIN dashboard**
  - Thêm nút xác nhận VietQR/tiền mặt, xác nhận hoàn tiền.
  - Bỏ nút `updateBookingStatus` tùy ý và `PATCH /status`.
  - Doanh thu hiển thị net.
- [ ] **Step 8: Kiểm tra thủ công UI** (chưa cần SQL: dùng mock) và `npm test`.

**Verify:** `grep -n "0\.3\|deposit\|orderAmount" public/js/app.js` không còn phép tính tiền; chỉ còn hiển thị field server trả.

---

## Task 10: Mock `api.js` đồng bộ shared + test chống lặp

**Files:**
- Modify: `public/js/api.js`
- Create: `tests/paymentDuplication.test.js`

- [ ] **Step 1: Xóa logic trùng**
  - `10503-10520`: dùng `SZPricing.buildSlots/calculatePrice`.
  - `10620-10632`: bỏ nhận `orderAmount`; dùng `getQuote` mock.
  - `10654-10675`: dùng `SZPricing.calculatePrice`.
  - `10686`, `10730-10751`, `10755-10778`: dùng state machine, không tự set PAID/REFUNDED, cancel tính đủ 2 giờ.
- [ ] **Step 2: Mock payment flow**
  - `POST /payments/:id/vnpay` trả `paymentUrl` giả + lưu `payment_code`;
  - `mockVnpayCallback` mô phỏng IPN (dùng cùng policy), chỉ ADMIN/mock internal gọi;
  - `POST /payments/:id/confirm` yêu cầu `isAdmin`;
  - `POST /payments/:id/refund/confirm` yêu cầu `isAdmin`;
  - `expireStale` lười ở đầu `handleFallback`.
- [ ] **Step 3: Test tĩnh chống lặp** (đọc file như `roleAccess.test.js`):
  - `app.js`/`api.js` không chứa `* 0.3`, `150000`, `discountPercent`, `orderAmount` (trừ chuỗi UI);
  - `api.js` có `SZPricing.calculatePrice`, `SZPaymentPolicy.calculateRefund`;
  - `src/` không chứa `status: 'PAID'` ngoài service.
- [ ] **Step 4: `npm test`; kiểm tra mock end-to-end bằng tay (đặt, hủy, hết hạn).**

**Verify:** test chống lặp đỏ trước khi sửa, xanh sau khi sửa.

---

## Task 11: Review/đánh giá và các điểm phụ thuộc trạng thái

**Files:**
- Modify: `src/controllers/review.controller.js`
- Modify: `src/controllers/booking.controller.js` (nếu còn)
- Modify: `public/js/app.js`
- Modify: `public/js/api.js`
- Test: bổ sung `tests/bookingService.test.js` hoặc `tests/review.test.js`

- [ ] **Step 1:** Đổi điều kiện đánh giá từ `status === 'COMPLETED'` sang `status === 'CONFIRMED' && endAt <= now` (dùng `start_at` + duration).
- [ ] **Step 2:** Cập nhật UI hiển thị nút đánh giá theo cùng điều kiện.
- [ ] **Step 3:** Bỏ mọi tham chiếu `COMPLETED`/`REJECTED` còn lại; `grep` xác nhận.
- [ ] **Step 4:** Test: chưa tới giờ kết thúc → 400; đã qua → tạo review được; booking CANCELLED/EXPIRED → 400.

**Verify:** `grep -rn "COMPLETED\|REJECTED" src public/js prisma` chỉ còn trong migration/backfill có chủ đích.

---

## Task 12: Tài liệu và cấu hình

**Files:**
- Modify: `README.md`
- Modify: `.env.example`

- [ ] Cập nhật luồng thanh toán: 3 phương thức, giữ chỗ 15 phút, trạng thái mới, hoàn tiền 2 giờ.
- [ ] Thêm biến `VNP_*` vào `.env.example` với placeholder; ghi rõ cần public URL cho IPN.
- [ ] Ghi chú chạy migration/seed và fallback demo.
- [ ] `grep -rn "COMPLETED\|SUCCESS\|UNPAID\|MoMo\|BANK_TRANSFER" README.md` không còn mô tả sai.

---

## Task 13: Kiểm thử tổng và bàn giao

- [ ] `npm test` toàn bộ; ghi số test pass/fail.
- [ ] Chạy `node -e "require('./shared/pricing'); require('./shared/paymentPolicy')"`.
- [ ] Chạy server với SQL Server thật (nếu có); seed lại; kiểm tra migration 2 lần.
- [ ] **Kiểm thử tay bắt buộc:**
  1. Đặt 19:00-21:00, không mã → tổng 440.000; quote và DB khớp.
  2. Đặt 17:30-19:00 → 330.000 (test B12).
  3. Áp `CHAOBANMOI` → 396.000; sửa body/quote trên client không đổi số server.
  4. VietQR: ADMIN confirm → booking CONFIRMED, payment PAID, notification 1 lần.
  5. Tiền mặt: ADMIN confirm → như trên.
  6. VNPay sandbox: thanh toán thành công → IPN PAID; mở lại return URL → không đổi; gọi IPN lần 2 → `02`.
  7. VNPay thất bại → payment FAILED, booking PENDING tới khi hết hạn.
  8. Hủy cách 3 giờ → REFUND_PENDING đúng 396.000; ADMIN confirm → REFUNDED.
  9. Hủy cách 1 giờ → CANCELLED, payment PAID, refund 0.
  10. Chờ 15 phút (hoặc chỉnh `hold_expires_at`) → EXPIRED, slot mở lại.
  11. Bắn 2 request chồng giờ bằng script song song → một 409.
  12. CUSTOMER gọi `/payments/:id/confirm` → 403; `/pay` → 404.
- [ ] **Rà lặp code cuối dự án:**
  - `grep -rn "0\.3\|150000\|discountPercent\|orderAmount" src public/js shared`
  - `grep -rn "status: 'PAID'\|status: 'REFUNDED'" src public/js`
  - `grep -rn "UPDATE dbo" src`
  - `grep -rn "notification.create" src`
  - Gộp mọi đoạn logic giống nhau còn lại trước khi báo xong.
- [ ] Cập nhật `README`, `schema.prisma`; liệt kê file đổi/quyết định/chỗ cần kiểm tra tay.

---

## Thứ tự commit đề xuất

1. `payment-policy + pricing shared + tests`
2. `db helpers + migrations + seed/schema`
3. `coupon/notification/booking services + tests`
4. `vnpay + payment service + tests`
5. `payment routes/controllers + quyền`
6. `frontend checkout/payment`
7. `mock parity + duplication guard`
8. `review/admin/revenue + docs`

Mỗi commit phải `npm test` xanh. Không commit file `.env`.

## Rollback

- Nếu migration lỗi trên DB thật: dừng server, backup `sportzone_db`, sửa câu SQL, chạy lại; migration chỉ thêm cột/bảng, không drop dữ liệu cũ.
- Nếu frontend lỗi sau deploy: revert commit frontend; API mới vẫn tương thích dữ liệu cũ nhờ migration backfill.
- Nếu VNPay sandbox không nhận IPN: kiểm tra `BASE_URL` public, `VNP_IPN_URL`, chữ ký; dùng return URL để xác nhận thủ công tạm thời, không tắt verify.

## Điểm cần người duyệt quyết

- D1 bỏ cọc 30% (ảnh hưởng UI checkout và seed demo).
- D3 bỏ `COMPLETED`/`REJECTED` (ảnh hưởng đánh giá, dashboard, dữ liệu cũ).
- D6 VietQR không có webhook, ADMIN xác nhận tay.

Nếu duyệt D1 theo hướng giữ cọc, phải bổ sung task: thêm payment thứ hai cho phần còn lại + trạng thái `DEPOSIT_PAID`/`PARTIALLY_PAID`; spec hiện tại chưa bao gồm.
