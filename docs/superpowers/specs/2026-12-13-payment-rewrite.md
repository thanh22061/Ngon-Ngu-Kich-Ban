# Thiết kế: Làm lại module thanh toán SportZone

**Ngày:** 2026-12-13
**Phạm vi:** Backend Express + SQL Server bridge + SPA Vanilla JS + mock fallback `public/js/api.js`.
**Trạng thái:** Đề xuất, chờ duyệt. **Chưa sửa code ứng dụng.**

---

## 1. Mục tiêu

1. Một nguồn tính tiền duy nhất ở server; client chỉ hiển thị.
2. Một máy trạng thái rõ ràng cho booking và payment, mọi thay đổi đi qua service.
3. Giữ chỗ có thời hạn (`HOLD_MINUTES`) và tự giải phóng.
4. Chống race condition bằng `UPDATE ... WHERE status = ...` + ràng buộc UNIQUE ở DB, vì bridge không có transaction thật.
5. Ba phương thức: VNPay Sandbox (IPN + return, verify chữ ký), VietQR (ADMIN xác nhận tay), tiền mặt (ADMIN đánh dấu đã thu).
6. Hoàn tiền theo chính sách: hủy trước giờ chơi **>= 2 giờ** thì hoàn **đúng số thực trả**, dưới 2 giờ không hoàn.
7. Không lặp logic: backend, frontend, mock cùng gọi `shared/pricing.js` và `shared/paymentPolicy.js`.

## 2. Goals

- Số tiền là số nguyên VND, server tính và lưu; không endpoint nào nhận số tiền từ client.
- Booking: `PENDING -> CONFIRMED | CANCELLED | EXPIRED`.
- Payment: `PENDING -> PAID | FAILED | REFUND_PENDING | REFUNDED`.
- Không còn đường nào để CUSTOMER tự đánh dấu đã thanh toán.
- VNPay: từ chối callback thiếu/sai chữ ký, sai số tiền, sai mã đơn vị; xử lý lặp lại an toàn.
- Có test `node:test` cho pricing, policy, service, route và chống lặp code.

## 3. Non-goals

- Không làm refund API tự động của VNPay (đồ án chỉ cần REFUND_PENDING + ADMIN xác nhận đã chuyển khoản).
- Không thêm cổng thanh toán khác (MoMo, VNPay QR, thẻ quốc tế...).
- Không đổi sang ORM/transaction thật; vẫn dùng `SqlServerBridge`.
- Không làm webhook ngân hàng cho VietQR (không có API công khai trong phạm vi đồ án).
- Không làm đặt nhiều sân trong một đơn, không làm ví điện tử, không làm invoice/PDF.
- Không giữ trạng thái `COMPLETED`/`REJECTED` (xem quyết định D3).

## 4. Ràng buộc

- CommonJS backend, UMD cho `shared/`.
- `shared/` được mount tại `/shared` (`src/app.js:28`); `public/index.html` phải nạp thêm 2 script mới.
- Bridge không có transaction thật: `src/config/db.js:226-234` chỉ `Promise.all` hoặc gọi hàm, không rollback.
- Mọi migration phải idempotent, chạy lại nhiều lần không lỗi (`src/config/migrations.js`).
- Múi giờ nghiệp vụ GMT+7, không phụ thuộc TZ của máy chủ.
- Không hard-code secret VNPay; dùng env và cập nhật `.env.example`.
- Test hiện có (47 test) phải tiếp tục pass.

---

## 5. Hiện trạng

### 5.1. Luồng hiện tại

1. **Xem lịch trống:** `GET /venues/:id/availability` (`src/controllers/venue.controller.js:159-246`) sinh slot 1 giờ từ `openTime` đến `closeTime`, mỗi slot lấy giá theo `price_rules` dựa trên giờ bắt đầu, không khớp rule thì mặc định `150000`.
2. **Chọn giờ:** `app.js` cộng `slot.price` của các slot đã chọn (`public/js/app.js:2934`, `3008`). Đây là giá hiển thị, không phải giá server chốt.
3. **Áp mã:** `POST /coupons/apply` nhận `orderAmount` do client gửi (`src/controllers/coupon.controller.js:28,51`), trả `discountAmount`; `app.js` lưu số giảm này vào `bookingDraft.discountAmount` (`app.js:3232-3238`).
4. **Tạo đơn:** `POST /bookings` (`src/controllers/booking.controller.js:15-204`) tự tính lại giá, trừ mã, tính cọc 30%, mở `$transaction` giả, kiểm tra trùng lịch trong bộ nhớ, tạo booking `PENDING`, payment `UNPAID`, tăng `coupons.used_count`, tạo 2 notification.
5. **Thanh toán VNPay:** UI mở modal giả lập (`app.js:3538-3589`) rồi gọi `POST /payments/:bookingId/pay` (`app.js:3591-3604`). Endpoint này cho chính CUSTOMER tự set `PAID` + booking `CONFIRMED` (`src/controllers/payment.controller.js:199-265`). `POST /payments/create-url` có tồn tại nhưng **không nơi nào gọi**.
6. **Thanh toán VietQR:** UI hiển thị QR với số tiền = 30% `totalAmount` (`app.js:3358-3366`), nút "Tôi đã chuyển khoản xong" cũng gọi `/pay` tự xác nhận (`app.js:3514-3527`).
7. **Tiền mặt:** không có bước thu tiền. ADMIN bấm "Duyệt" để đổi status; khi đổi `COMPLETED`, backend tự set payment `PAID` (`booking.controller.js:425-430`).
8. **Hủy:** `POST /bookings/:id/cancel` (`booking.controller.js:334-394`). Nếu đã `PAID` và còn >= 2 giờ thì set payment `REFUNDED` ngay, không ghi số tiền hoàn, không có bước ADMIN chuyển tiền.
9. **Hoàn tiền ADMIN:** `POST /payments/:bookingId/refund` (`payment.controller.js:271-315`) chỉ đổi trạng thái, không tính số hoàn, không kiểm tra chính sách 2 giờ.

### 5.2. Trạng thái đang dùng (không nhất quán)

| Nơi | Booking | Payment |
|---|---|---|
| Code backend | `PENDING`, `CONFIRMED`, `CANCELLED`, `COMPLETED`, `REJECTED` | `UNPAID`, `PAID`, `FAILED`, `REFUNDED` |
| Seed SQL | `PENDING`, `CONFIRMED`, `COMPLETED` | `UNPAID`, **`SUCCESS`** (`prisma/sportzone_sqlserver.sql:776-778`) |
| Frontend/mock | `PENDING`, `CONFIRMED`, `COMPLETED`, `CANCELLED`, `REJECTED` | `UNPAID`, `PAID`, `REFUNDED` |
| Prisma schema | 5 trạng thái (`prisma/schema.prisma:192`) | `UNPAID`, `PAID`, `FAILED`, `REFUNDED` (`schema.prisma:215`) |

Hệ quả: 3 đơn demo có payment `SUCCESS` bị coi là chưa thanh toán; doanh thu admin lọc `status='PAID'` (`src/controllers/admin.controller.js:27-30`) nên bằng 0.

### 5.3. Mọi nơi đang tính tiền

| # | Vị trí | Công thức / hành vi |
|---|---|---|
| 1 | `src/controllers/venue.controller.js:195-223` | Slot 1 giờ; `price = rule.price` theo `slotStart`, không khớp thì `150000` |
| 2 | `public/js/app.js:2934-2936` | `rawTotal = Σ slot.price`; `final = max(0, raw - discountAmount)`; `deposit = round(final * 0.3)` |
| 3 | `public/js/app.js:3008-3010` | Lặp lại y hệt công thức trên ở trang checkout |
| 4 | `public/js/app.js:3230-3238` | Gửi `orderAmount = Σ slot.price` lên `/coupons/apply`, nhận discount |
| 5 | `src/controllers/coupon.controller.js:51-70` | `discount = orderAmount * percent / 100`, chặn `maxDiscount` |
| 6 | `src/controllers/booking.controller.js:64-77` | Lặp giờ `h1..h2`, `price` theo `HH:00`, fallback rule đầu tiên hoặc `150000` |
| 7 | `src/controllers/booking.controller.js:108-117` | `discount = rawTotal * percent / 100`, chặn max; `deposit = round(final * 0.3)` |
| 8 | `public/js/app.js:3359`, `3539` | QR/VNPay hiển thị `round(totalAmount * 0.3)` |
| 9 | `src/controllers/payment.controller.js:42,88` | VNPay lấy `amount = booking.totalAmount` (100%), **không phải cọc 30%**; `vnp_Amount = amount * 100` |
| 10 | `public/js/api.js:10503-10520` | Mock availability lặp công thức slot 1 giờ + fallback `150000` |
| 11 | `public/js/api.js:10620-10632` | Mock coupon nhận `orderAmount` từ client |
| 12 | `public/js/api.js:10654-10675` | Mock booking lặp giờ theo `h1..h2`, fallback `150000` |
| 13 | `public/js/api.js:10686` | Mock `deposit = round(total * 0.3)` |
| 14 | `src/controllers/admin.controller.js:363-388` | Doanh thu venue = `SUM(bookings.totalAmount)` cho `CONFIRMED`/`COMPLETED` (chưa trừ hoàn) |

Tổng cộng: **14 chỗ** tính tiền với ít nhất **5 công thức khác nhau**, không chỗ nào là nguồn chân lý.

---

## 6. Lỗi và lỗ hổng

### 6.1. Bảng tổng hợp

| ID | Mức | Lỗi | Vị trí | Nguyên nhân |
|---|---|---|---|---|
| B1 | Chặn demo | `h1`/`h2` không tồn tại trong vòng lặp tính giá backend | `booking.controller.js:66` | Biến chưa khai báo; mọi `POST /bookings` ném `ReferenceError` → 500 |
| B2 | Nghiêm trọng | 500 từ B1 làm frontend chuyển vĩnh viễn sang mock | `public/js/api.js:10168-10172` | Mọi response >= 500 đều bật `isFallbackMode`, che lỗi thật |
| B3 | Nghiêm trọng | Client tự xác nhận đã thanh toán | `payment.controller.js:199-265`; `app.js:3514,3591` | `/pay` chỉ kiểm tra chủ đơn, không kiểm tra tiền/chữ ký |
| B4 | Nghiêm trọng | Callback VNPay không có chữ ký vẫn được chấp nhận | `payment.controller.js:141` | Điều kiện `if (secureHash && secureHash !== signed)` bỏ qua khi thiếu hash |
| B5 | Nghiêm trọng | Không kiểm tra số tiền callback | `payment.controller.js:145-181` | Chỉ đọc `vnp_ResponseCode`, bỏ qua `vnp_Amount`, `vnp_TransactionStatus`, `vnp_TmnCode` |
| B6 | Nghiêm trọng | Sai số tiền thu/hoàn | `payment.controller.js:42,88`; `app.js:3359,3539` | UI thu 30% cọc, server ghi payment 100% và hoàn 100% |
| B7 | Cao | Không idempotent | `payment.controller.js:157-189`; `booking.controller.js:363-384` | Không guard theo trạng thái; callback lặp/return + IPN có thể chạy 2 lần |
| B8 | Cao | Race đặt sân | `db.js:226-234`; `sportzone_sqlserver.sql:186` | `$transaction` giả; check trùng lịch trong RAM; UNIQUE chỉ chặn trùng `start_time`, không chặn giao khoảng |
| B9 | Cao | Không hết hạn giữ chỗ | Toàn repo không có `hold_expires_at`/`HOLD_MINUTES`; `venue.controller.js:177` chỉ loại `CANCELLED`,`REJECTED` | Slot `PENDING` bị khóa vĩnh viễn |
| B10 | Cao | Race cập nhật trạng thái/`used_count` | `db.js:639-656` đọc rồi ghi; `booking.controller.js:170-175` | Không có `UPDATE ... WHERE status`, lost update |
| B11 | Cao | Tin số tiền client khi áp mã | `coupon.controller.js:28,51`; `api.js:10624` | Base tính giảm giá lấy từ body |
| B12 | Trung bình | Slot 1 giờ bỏ phút, sai giờ mở/đóng | `venue.controller.js:196-203`; `api.js:10503-10505` | `parseInt('05:30') = 5`, `parseInt('23:30') = 23`; không hỗ trợ slot 30 phút |
| B13 | Trung bình | Fallback giá im lặng `150000` | `venue.controller.js:218`; `booking.controller.js:74`; `api.js:10662` | Không có rule vẫn bán với giá mặc định |
| B14 | Trung bình | Múi giờ phụ thuộc server | `src/utils/dateTime.js:7-14`; `booking.controller.js:357-361` | Dùng `setHours` local, không cố định GMT+7 |
| B15 | Trung bình | Hoàn tiền sai nghiệp vụ | `booking.controller.js:369-374`; `payment.controller.js:284-294` | Không tính 2 giờ ở endpoint admin, không lưu số hoàn, set `REFUNDED` ngay |
| B16 | Trung bình | Ma sát trạng thái | `booking.controller.js:400-430` | ADMIN set tùy ý; `COMPLETED` tự biến `UNPAID` thành `PAID` |
| B17 | Trung bình | Mã giao dịch dễ đoán/đổi | `payment.controller.js:41,44-57` | `bookingCode + 4 số cuối timestamp`; upsert đổi `transactionId`, callback cũ mồ côi |
| B18 | Thấp | Secret hard-code | `payment.controller.js:8-9` | Trái quy tắc AGENTS; chưa có trong `.env.example` |
| B19 | Thấp | Mock lệch backend | `api.js:10730-10740,10755-10778` | Hủy luôn "hoàn tiền"; không kiểm tra 2 giờ/quyền sở hữu |
| B20 | Thấp | Không có test thanh toán | `tests/` | 47 test hiện tại chỉ auth/role/2FA/rate limit |

### 6.2. Ví dụ số cụ thể: nguyên nhân gốc của lỗi tính tiền

Giả sử sân có bảng giá:

| Khung giờ | Giá |
|---|---|
| 05:30 - 17:00 | 150.000 đ |
| 17:00 - 23:30 | 220.000 đ |

Khách chọn **19:00 - 21:00**, không dùng mã.

- Availability trả 2 slot: `19:00-20:00` = 220.000, `20:00-21:00` = 220.000.
- `app.js:2934` tính `rawTotal = 440.000`.
- `app.js:3359` / `3539` hiển thị **cọc 30% = 132.000 đ**.
- `booking.controller.js:117` lưu `depositAmount = 132.000` nhưng `totalAmount = 440.000`.
- `booking.controller.js:159-166` tạo payment với `amount = 440.000`.
- Nếu dùng `POST /payments/create-url`, `payment.controller.js:42,88` gửi VNPay **44.000.000** (đơn vị xu) = **440.000 đ**, trong khi modal ghi 132.000 đ.
- `/pay` hiện tại lại set `PAID` cho **440.000 đ** dù khách chỉ thấy 132.000 đ.
- Khi hủy trước 2 giờ, `booking.controller.js:369-374` đổi payment sang `REFUNDED` cho toàn bộ **440.000 đ** → hệ thống ghi hoàn thừa **308.000 đ** (hoàn 233% số thực trả).

**Nguyên nhân gốc:** không có một nguồn giá/quote duy nhất. Cùng một đơn được tính 3 lần bằng 3 công thức (availability, UI, backend), mỗi nơi hiểu "amount" là một thứ khác nhau (giá sân / cọc 30% / số phải thu), và số tiền cuối cùng không được chốt ở server tại thời điểm tạo payment. Lỗi `h1`/`h2` ở `booking.controller.js:66` là triệu chứng nặng nhất của việc backend có công thức riêng nhưng không được chạy thử.

### 6.3. Ví dụ số: client sửa số tiền áp mã

- Giá gốc 440.000, mã giảm 10% không có `maxDiscount`.
- Client gửi `POST /coupons/apply { code, orderAmount: 1000000 }`.
- `coupon.controller.js:60` trả `discountAmount = 100.000`; UI hiển thị tổng **340.000**.
- Khi tạo đơn, backend tự tính lại trên 440.000 → giảm **44.000**, tổng **396.000**.
- Chênh lệch UI/server **56.000 đ**; nếu gateway lấy số server thì khách bị thu nhiều hơn màn hình.

### 6.4. Ví dụ số: bỏ phút trong công thức giá

- Khách đặt **17:30 - 19:00** (1,5 giờ).
- Công thức `for (h = 17; h < 19; h++)` chỉ cộng 1 slot = **220.000**.
- Giá đúng phải là 1,5 × 220.000 = **330.000** → thiếu **110.000 đ**.
- Nếu đặt **16:30 - 17:30** (qua biên giờ thường/giờ vàng), công thức cũ tính cả 2 slot theo giờ bắt đầu `16:00` = 150.000 × 2 = **300.000**, trong khi đúng phải là 150.000 + 220.000 = **370.000** → thiếu **70.000 đ**.

### 6.5. Ví dụ số: race đặt sân

- Hai request đồng thời: A đặt `19:00-21:00`, B đặt `20:00-22:00`, cùng sân/ngày.
- Cả hai đọc danh sách booking trước khi bên kia ghi; check overlap trong RAM đều pass.
- UNIQUE hiện tại là `(court_id, booking_date, start_time)`; `19:00 != 20:00` nên cả hai INSERT thành công.
- Kết quả: sân bị bán trùng 20:00-21:00, thu **440.000 + 440.000 = 880.000 đ** cho 3 giờ vật lý.

---

## 7. Thiết kế mới

### 7.1. Nguyên tắc

1. **Server là nguồn duy nhất** của giá, giảm giá, tổng tiền, số hoàn.
2. **Quote trước, ghi sau:** client xin quote để hiển thị; khi tạo đơn server tính lại từ dữ liệu DB, bỏ qua mọi số tiền client gửi.
3. **Mọi chuyển trạng thái có guard:** `UPDATE ... WHERE id = ? AND status IN (...)`; số dòng = 0 nghĩa là thua race hoặc sai trạng thái → 409/410.
4. **DB là trọng tài:** ràng buộc UNIQUE chặn overlap; service chỉ dịch lỗi thành 409.
5. **Không transaction thật:** dùng thứ tự ghi + compensating delete/rollback tường minh.
6. **Tiền tệ:** số nguyên VND (`Math.round`), không lưu phần lẻ.
7. **Thời gian:** mọi so sánh dùng helper GMT+7, không dùng `setHours` của server.

### 7.2. Cấu trúc module

```
shared/
  pricing.js            # UMD: buildSlots, calculatePrice, calculateCouponDiscount
  paymentPolicy.js      # UMD: status, transition, HOLD_MINUTES, refund, timezone
  roles.js              # đã có

src/services/
  bookingService.js     # createBooking, cancelBooking, expireStaleBookings, getQuote
  paymentService.js     # markPaid, markFailed, requestRefund, confirmRefund,
                        # createVnpayUrl, handleVnpayCallback
  couponService.js      # validateCoupon, reserve, release
  notificationService.js# notify(userId, type, params), template tập trung

src/utils/
  dbHelpers.js          # updateWhereStatus(...) + executeBatch + insertOrConflict
  vnpay.js              # buildPaymentUrl, verifySignature (timingSafeEqual)
  dateTime.js           # giữ hàm cũ, chuyển sang dùng shared GMT+7

src/middleware/
  ensureBookingAccess.js# chủ đơn hoặc ADMIN

src/config/
  migrations.js         # thêm PAYMENT_REWRITE_SQL idempotent
  roles.js              # đã có
```

Controller chỉ: validate input → gọi service → trả response. Không controller nào tự tính tiền hay tự set trạng thái.

### 7.3. Máy trạng thái

**Booking**

| Từ | Sang | Điều kiện | Ai |
|---|---|---|---|
| `PENDING` | `CONFIRMED` | payment chuyển `PAID` | hệ thống |
| `PENDING` | `CANCELLED` | khách hủy / ADMIN hủy | CUSTOMER chủ đơn, ADMIN |
| `PENDING` | `EXPIRED` | `hold_expires_at < now` | job hết hạn |
| `CONFIRMED` | `CANCELLED` | khách/ADMIN hủy, hoàn theo chính sách | CUSTOMER chủ đơn, ADMIN |
| `CANCELLED` | — | trạng thái cuối | — |
| `EXPIRED` | — | trạng thái cuối | — |

**Payment**

| Từ | Sang | Điều kiện | Ai |
|---|---|---|---|
| `PENDING` | `PAID` | VNPay IPN hợp lệ **hoặc** ADMIN xác nhận VietQR/tiền mặt | hệ thống / ADMIN |
| `PENDING` | `FAILED` | VNPay trả mã lỗi, booking hết hạn, ADMIN đánh dấu thất bại | hệ thống / ADMIN |
| `FAILED` | `PENDING` | khách tạo lại phiên VNPay | hệ thống |
| `PAID` | `REFUND_PENDING` | hủy đủ điều kiện hoặc thanh toán muộn cho đơn đã hủy/hết hạn | hệ thống |
| `REFUND_PENDING` | `REFUNDED` | ADMIN xác nhận đã chuyển tiền hoàn | ADMIN |
| `PAID` | `PAID` | hủy dưới 2 giờ: không hoàn, giữ nguyên `PAID` | hệ thống |
| `REFUNDED` | — | trạng thái cuối | — |

Bảng chuyển hợp lệ khai báo **một lần** trong `shared/paymentPolicy.js`; backend và mock cùng dùng. Chuyển sai → 409.

**Quyết định D3 — bỏ `COMPLETED`/`REJECTED`:** đúng máy trạng thái yêu cầu. Đánh giá sân đổi điều kiện thành "booking `CONFIRMED` và giờ kết thúc đã qua"; thống kê "đã chơi xong" suy ra từ thời gian; doanh thu suy ra từ payment. Nếu muốn giữ `COMPLETED`, phải thêm vào bảng chuyển và chấp nhận lệch yêu cầu.

### 7.4. Giữ chỗ và chống race

- `HOLD_MINUTES = 15` trong `shared/paymentPolicy.js`.
- Khi tạo booking: `hold_expires_at = now + 15 phút` (server), lưu cả `start_at` (UTC instant của giờ chơi GMT+7).
- Hết hạn: job chạy mỗi 60 giây trong `src/server.js` (`setInterval(...).unref()`), gọi thêm một lần "lười" trước availability và trước khi tạo booking. Endpoint ADMIN `POST /admin/bookings/expire` để test/chạy tay.
- Câu lệnh hết hạn (một batch, idempotent):

```sql
SET NOCOUNT ON;
DECLARE @ids TABLE (id INT PRIMARY KEY);
UPDATE dbo.bookings
SET status = 'EXPIRED', updated_at = SYSUTCDATETIME()
OUTPUT DELETED.id INTO @ids(id)
WHERE status = 'PENDING' AND hold_expires_at IS NOT NULL AND hold_expires_at < SYSUTCDATETIME();
UPDATE p
SET status = 'FAILED', failure_reason = N'Hết hạn giữ chỗ', updated_at = SYSUTCDATETIME()
FROM dbo.payments p JOIN @ids i ON i.id = p.booking_id
WHERE p.status = 'PENDING';
SELECT COUNT(*) AS affected FROM @ids;
```

- Chống overlap: bảng `booking_slots` với UNIQUE `(court_id, slot_date, slot_start)`, mỗi ô 30 phút. Mọi đơn phải insert đủ các ô; ô nào trùng → lỗi 2627/2601 → xóa booking vừa tạo (cascade xóa slot/payment) → trả 409. Cách này chặn cả trường hợp `19:00-21:00` và `20:00-22:00`.
- Chống race trạng thái: `dbHelpers.updateWhereStatus(table, id, expectedStatuses, data)` chạy một câu `UPDATE ... WHERE id = ? AND status IN (...)`, trả `@@ROWCOUNT`. Không đọc-rồi-ghi.
- Chống race coupon: `UPDATE dbo.coupons SET used_count = used_count + 1 WHERE id = ? AND is_active = 1 AND used_count < usage_limit AND valid_from <= @now AND valid_until >= @now`; rowcount 0 → hủy đơn.
- Tạo booking theo thứ tự: booking → slots → payment → coupon → notification (best-effort). Lỗi ở bước sau thì xóa booking để nhả slot/payment; coupon đã tăng thì gọi `release`.

### 7.5. Tính giá và mã giảm giá

`shared/pricing.js`:

```js
buildSlots(startTime, endTime, stepMinutes = 30) -> [{ startTime, endTime }]
calculatePrice({ priceRules, startTime, endTime, dayOfWeek })
  -> { slots: [{ startTime, endTime, price }], subtotal, durationMinutes }
calculateCouponDiscount({ subtotal, coupon, now })
  -> { discountAmount, finalAmount }
```

Quy tắc:

- Chỉ nhận giờ aligned 30 phút, `start < end`, cùng ngày, nằm trong `openTime..closeTime`.
- Mỗi ô 30 phút lấy rule có `start_time <= slotStart < end_time`; nếu rule có `day_of_week` thì phải khớp; **không khớp rule nào → ném lỗi `NO_PRICE_RULE`** (400), không fallback im lặng.
- Giá mỗi ô là giá của rule (giá theo giờ, không nhân tỉ lệ 30 phút) — đúng với dữ liệu seed hiện tại (rule tính theo giờ). Nếu sau này cần giá 30 phút, thêm cột `billing_unit_minutes` (ngoài phạm vi).
- `subtotal = Σ slot.price`, làm tròn nguyên VND.
- Coupon: `discount = min(floor(subtotal * discountPercent / 100), maxDiscount ?? ∞)`, `final = max(0, subtotal - discount)`.
- `calculateCouponDiscount` nhận `now` để kiểm tra `validFrom/validUntil` GMT+7 và `usedCount < usageLimit` (caller kiểm tra).

`getQuote` (bookingService) là nơi duy nhất ráp pricing + coupon + giữ chỗ:

```js
getQuote({ court, bookingDate, startTime, endTime, couponCode, now })
  -> { slots, subtotal, discountAmount, totalAmount, coupon, holdMinutes }
```

Endpoint `POST /bookings/quote` trả đúng object này; `POST /bookings` gọi lại cùng hàm rồi ghi DB. Client không gửi `subtotal`, `discountAmount`, `totalAmount`, `depositAmount`.

### 7.6. Phương thức thanh toán

**Quyết định D1 — bỏ cọc 30%, thu một lần toàn bộ `totalAmount`.** Lý do: cọc 30% là nguồn gốc trực tiếp của B6, đòi hỏi thêm trạng thái "đã cọc / còn nợ", thu phần còn lại tại sân và hoàn từng phần — vượt nhu cầu đồ án. Nếu giữ cọc, phải thêm `deposit_amount` là số payment thực thu và một payment thứ hai cho phần còn lại; không làm trong phạm vi này.

**VNPay Sandbox**

1. `POST /payments/:bookingId/vnpay` (chủ đơn):
   - booking phải `PENDING`, chưa hết hạn; payment `PENDING` hoặc `FAILED`.
   - Sinh `payment_code = SZ{bookingId}-{attempt}`; lưu `payment_code`, `payment_method='VNPAY'`, `status='PENDING'`, `amount = booking.total_amount`.
   - Build URL từ `VNPAY_*` env, `vnp_Amount = amount * 100`, `vnp_IpAddr`, `vnp_CreateDate` GMT+7, `vnp_ExpireDate = hold_expires_at`.
   - Trả `{ paymentUrl, amount, expiresAt }`.
2. `GET /payments/vnpay-ipn` (public, VNPay gọi):
   - Verify chữ ký bằng `timingSafeEqual`; thiếu/sai → `{RspCode:'97'}`.
   - Kiểm tra `vnp_TmnCode`, parse `bookingId` từ `vnp_TxnRef`, tìm payment.
   - `vnp_ResponseCode === '00'` **và** `vnp_TransactionStatus === '00'` **và** `vnp_Amount / 100 === payment.amount`.
   - Gọi `paymentService.markPaid` (guard `PENDING -> PAID`). Lặp lại: payment đã `PAID` → `{RspCode:'02'}`.
   - Sai số tiền → `{RspCode:'04'}`, không đổi trạng thái, ghi log/audit.
   - Sai mã đơn vị → `{RspCode:'01'}`.
3. `GET /payments/vnpay-return` (public, trình duyệt):
   - Verify chữ ký như IPN, **không tự set PAID** nếu IPN chưa tới? Thực tế return có thể tới trước IPN; dùng chung `handleVnpayCallback` idempotent, sau đó redirect `302` về `BASE_URL/?payment=success|failed&code=...`.
   - SPA đọc query, gọi lại `GET /bookings/:id` và hiển thị trạng thái thật.

**VietQR (ADMIN xác nhận tay)**

- Booking tạo với `payment_method='VIETQR'`, payment `PENDING`, `amount = totalAmount`.
- UI hiển thị QR với `amount` lấy từ server (không tự nhân 0.3), nội dung `bookingCode`.
- Khách bấm "Tôi đã chuyển khoản" chỉ ghi nhận ý kiến (notification cho ADMIN), **không đổi trạng thái**.
- ADMIN thấy danh sách chờ, đối chiếu sao kê, gọi `POST /payments/:bookingId/confirm { method:'VIETQR', note }` → `markPaid`.

**Tiền mặt**

- Booking `PENDING`, payment `PENDING`, method `CASH`.
- ADMIN thu tiền tại sân, gọi cùng endpoint confirm với `method:'CASH'` → `markPaid`.

**Không còn** `MOMO`, `BANK_TRANSFER`, `UNPAID`, `SUCCESS`.

### 7.7. Hủy và hoàn tiền

- `cancelBooking(bookingId, actor, reason)`:
  1. Load booking + payment; `ensureBookingAccess`.
  2. Chỉ `PENDING`/`CONFIRMED`; dùng `canTransitionBooking`.
  3. Tính `calculateRefund({ paidAmount, startAt, now })`:
     - chưa `PAID` hoặc `paidAmount = 0` → 0;
     - `startAt - now >= 2 giờ` → hoàn 100% `paidAmount`;
     - ngược lại → 0.
  4. Guard booking `PENDING|CONFIRMED -> CANCELLED`; rowcount 0 → 409.
  5. Nếu payment `PAID` và `refundAmount > 0`: guard `PAID -> REFUND_PENDING`, lưu `refund_amount`.
  6. Nếu payment `PAID` và `refundAmount = 0`: giữ `PAID` (đã thu, không hoàn).
  7. Release coupon; notify khách + ADMIN.
- `confirmRefund(paymentId, adminId)`: guard `REFUND_PENDING -> REFUNDED`, lưu `refunded_at`, `confirmed_by`; notify. Đây là bước xác nhận chuyển khoản thực tế, không tự động.
- Hủy đơn đã `CANCELLED`/`EXPIRED` → 409 (không idempotent ngầm, tránh double refund).
- Payment đến muộn cho booking `CANCELLED`/`EXPIRED`: `markPaid` vẫn ghi nhận `PAID` (tiền đã vào), sau đó tự chuyển `REFUND_PENDING` với `refund_amount = paid_amount`, notify ADMIN. Không hồi sinh booking.

### 7.8. Idempotency

- Mọi chuyển trạng thái dùng `updateWhereStatus`; caller đọc lại trạng thái khi rowcount = 0 để quyết định 200 (đã xử lý) hay 409.
- VNPay IPN: khóa idempotency tự nhiên là `(payment_code, vnp_TransactionNo)`. Bảng `payment_events` có UNIQUE `event_key`; insert event trước, sau đó xử lý. Nếu event đã tồn tại và `processed_at` khác NULL → trả lại kết quả cũ. Nếu `processed_at` NULL → xử lý lại (các guard làm nó an toàn).
- Return URL không tạo side effect ngoài việc gọi chung handler; nếu IPN đã xử lý, return chỉ đọc trạng thái.
- Tạo booking: UNIQUE `booking_slots` biến lần bấm thứ hai thành 409, không tạo đơn thứ hai.
- `expireStaleBookings` chạy lặp an toàn nhờ `WHERE status='PENDING'`.

### 7.9. Bảo mật

- `VNP_HASH_SECRET`, `VNP_TMN_CODE` chỉ từ env; thiếu secret → lỗi cấu hình (500 rõ ràng), không dùng secret mặc định.
- So sánh hash bằng `crypto.timingSafeEqual` trên buffer cùng độ dài.
- Verify cả `vnp_TmnCode`, `vnp_Amount`, `vnp_ResponseCode`, `vnp_TransactionStatus`, `vnp_TxnRef`.
- Rate limit riêng cho endpoint tạo URL và IPN (dùng `express-rate-limit` đã có) để tránh spam.
- Không log secret/toàn bộ query string; chỉ log mã đơn, mã giao dịch, response code.
- `ensureBookingAccess` cho mọi endpoint đọc/ghi theo booking; ADMIN confirm/refund chỉ ADMIN.

### 7.10. Thay đổi DB

**Bảng `bookings` — thêm cột**

| Cột | Kiểu | Ghi chú |
|---|---|---|
| `subtotal_amount` | `DECIMAL(10,2) NOT NULL DEFAULT 0` | tổng trước giảm |
| `discount_amount` | `DECIMAL(10,2) NOT NULL DEFAULT 0` | số giảm |
| `paid_amount` | `DECIMAL(10,2) NOT NULL DEFAULT 0` | số thực thu (một nguồn cho refund) |
| `refund_amount` | `DECIMAL(10,2) NOT NULL DEFAULT 0` | số hoàn |
| `hold_expires_at` | `DATETIME2 NULL` | hạn giữ chỗ |
| `start_at` | `DATETIME2 NULL` | UTC instant của giờ chơi (GMT+7 → UTC) |
| `confirmed_at` | `DATETIME2 NULL` | |
| `cancelled_at` | `DATETIME2 NULL` | |
| `cancelled_by` | `INT NULL` | user id |
| `cancel_reason` | `NVARCHAR(500) NULL` | |

Giữ `total_amount`, `deposit_amount` để tương thích hiển thị; `deposit_amount` set 0 khi bỏ cọc (D1) và không dùng trong tính toán.

**Bảng `payments` — thêm/sửa**

| Cột | Kiểu | Ghi chú |
|---|---|---|
| `payment_code` | `VARCHAR(50) NULL` + UNIQUE | mã gửi gateway, format `SZ{bookingId}-{attempt}` |
| `paid_amount` | `DECIMAL(10,2) NULL` | số gateway/admin xác nhận |
| `refund_amount` | `DECIMAL(10,2) NULL` | |
| `refunded_at` | `DATETIME2 NULL` | |
| `confirmed_by` | `INT NULL` | ADMIN xác nhận VietQR/tiền mặt/hoàn |
| `vnp_transaction_no` | `VARCHAR(100) NULL` | |
| `vnp_response_code` | `VARCHAR(10) NULL` | |
| `vnp_bank_code` | `VARCHAR(30) NULL` | |
| `failure_reason` | `NVARCHAR(500) NULL` | |
| `raw_response` | `NVARCHAR(MAX) NULL` | audit |

Giữ `payment_time` làm thời điểm paid; thêm index `(status)`, `(payment_code)`.

**Bảng mới `booking_slots`**

```sql
CREATE TABLE dbo.booking_slots (
  id INT IDENTITY(1,1) PRIMARY KEY,
  booking_id INT NOT NULL,
  court_id INT NOT NULL,
  slot_date DATE NOT NULL,
  slot_start CHAR(5) NOT NULL,   -- '19:00'
  price DECIMAL(10,2) NOT NULL,
  CONSTRAINT UQ_booking_slots UNIQUE (court_id, slot_date, slot_start),
  CONSTRAINT FK_booking_slots_booking FOREIGN KEY (booking_id)
    REFERENCES dbo.bookings(id) ON DELETE CASCADE
);
```

**Bảng mới `payment_events`**

```sql
CREATE TABLE dbo.payment_events (
  id BIGINT IDENTITY(1,1) PRIMARY KEY,
  payment_id INT NOT NULL,
  booking_id INT NOT NULL,
  source VARCHAR(10) NOT NULL,        -- IPN | RETURN | ADMIN
  event_key VARCHAR(100) NOT NULL,
  response_code VARCHAR(10) NULL,
  amount DECIMAL(10,2) NULL,
  raw NVARCHAR(MAX) NULL,
  processed_at DATETIME2 NULL,
  created_at DATETIME2 NOT NULL DEFAULT SYSUTCDATETIME(),
  CONSTRAINT UQ_payment_events_key UNIQUE (event_key)
);
```

**Migration idempotent** (`src/config/migrations.js`):

- `COL_LENGTH` cho từng cột mới.
- `OBJECT_ID(...) IS NULL` cho 2 bảng mới.
- Backfill: `UNPAID -> PENDING`, `SUCCESS -> PAID`, `REJECTED -> CANCELLED`, `COMPLETED -> CONFIRMED`.
- Backfill `payment_code = CONCAT('SZ', booking_id, '-1')` cho payment cũ; thêm unique index sau khi backfill.
- Backfill `paid_amount = amount` cho payment `PAID`; `refund_amount = amount` cho `REFUNDED`; `hold_expires_at = DATEADD(MINUTE, 15, created_at)` cho booking `PENDING`; `start_at` từ `booking_date + start_time - 7 giờ`.
- Backfill `booking_slots` cho booking cũ chưa có slot: sinh ô 30 phút trong T-SQL (cursor/recursive CTE), bỏ qua booking `CANCELLED`/`EXPIRED`; nếu trùng UNIQUE thì đánh dấu log và bỏ qua (dữ liệu cũ có thể đã trùng).
- Tạo index `IX_bookings_status_hold`, `IX_payments_status`, `IX_payment_events_payment`.

Đồng thời cập nhật `prisma/sportzone_sqlserver.sql` (cấu trúc + seed) và `prisma/schema.prisma`. Seed đổi `SUCCESS -> PAID`, `COMPLETED -> CONFIRMED`, thêm `payment_code`, `paid_amount`, slot cho 3 đơn demo.

### 7.11. Endpoint

**Mới / đổi**

| Method | Path | Quyền | Chức năng |
|---|---|---|---|
| `POST` | `/api/v1/bookings/quote` | đăng nhập | Server tính slot/giá/giảm/tổng cho màn checkout |
| `POST` | `/api/v1/bookings` | đăng nhập | Tạo đơn từ quote server, giữ chỗ 15 phút |
| `POST` | `/api/v1/bookings/:id/cancel` | chủ đơn/ADMIN | Hủy + tính hoàn theo 2 giờ |
| `POST` | `/api/v1/payments/:bookingId/vnpay` | chủ đơn | Tạo URL VNPay (thay `create-url`) |
| `GET` | `/api/v1/payments/vnpay-ipn` | public | IPN, trả `RspCode/Message` |
| `GET` | `/api/v1/payments/vnpay-return` | public | Verify + redirect về SPA |
| `POST` | `/api/v1/payments/:bookingId/confirm` | ADMIN | Xác nhận VietQR/tiền mặt |
| `POST` | `/api/v1/payments/:bookingId/refund/confirm` | ADMIN | Xác nhận đã hoàn tiền |
| `POST` | `/api/v1/admin/bookings/expire` | ADMIN | Chạy job hết hạn thủ công |

**Xóa**

- `POST /api/v1/payments/create-url` (thay bằng `/vnpay`).
- `POST /api/v1/payments/:bookingId/pay` (CUSTOMER tự xác nhận).
- `POST /api/v1/payments/:bookingId/refund` (thay bằng `/refund/confirm`).
- `PATCH /api/v1/bookings/:id/status` (set trạng thái tùy ý).
- `POST /api/v1/coupons/apply` (thay bằng `/bookings/quote`; nếu cần giữ cho ADMIN thì chỉ ADMIN).

**Giữ nguyên:** `GET /bookings/me`, `GET /bookings/:id`, `GET /bookings/owner`, CRUD coupon của ADMIN, notifications, auth.

### 7.12. Frontend và mock

`public/index.html`: nạp thêm `/shared/pricing.js` và `/shared/paymentPolicy.js` trước `api.js`.

`public/js/app.js`:

- Xóa toàn bộ phép tính tiền/cọc/mã: `2934-2936`, `3008-3010`, `3230-3238` (đổi thành gọi quote), `3359`, `3539`.
- Checkout gọi `POST /bookings/quote` mỗi khi đổi slot/mã; hiển thị `subtotal`, `discountAmount`, `totalAmount`, `holdMinutes`.
- Bỏ modal VNPay giả lập và `confirmVNPayPaid`; nút VNPay gọi `/payments/:id/vnpay` rồi `window.location.href = paymentUrl`.
- VietQR: amount từ quote; nút "Tôi đã chuyển khoản" chỉ thông báo, chờ ADMIN; hiển thị đếm ngược từ `holdExpiresAt`.
- Tiền mặt: hiển thị hướng dẫn, chờ ADMIN xác nhận.
- Badge trạng thái + hộp lỗi 400/403/409/410 dùng một helper duy nhất (không copy theo màn hình).
- ADMIN dashboard: thêm nút "Xác nhận đã thu" (VietQR/tiền mặt), "Xác nhận đã hoàn tiền"; bỏ nút đổi trạng thái tùy ý; doanh thu hiển thị `paid - refund`.
- Hiển thị trạng thái thật sau khi VNPay redirect về (đọc query, gọi `GET /bookings/:id`).

`public/js/api.js` (mock):

- Xóa 2 vòng lặp giá `10503-10520`, `10654-10675`; gọi `window.SZPricing` / `require` tương ứng.
- Xóa `deposit * 0.3` (`10686`), các chỗ tự set `PAID`/`REFUNDED`.
- Mock dùng cùng state machine; mô phỏng IPN bằng hàm `mockVnpayCallback` nội bộ, không có đường tự xác nhận của CUSTOMER.
- Mock chạy `expireStale` lười ở đầu mỗi request.
- Không còn nhánh nhận `orderAmount` từ client.

### 7.13. Code cũ sẽ xóa

- `src/controllers/payment.controller.js`: toàn bộ 4 hàm cũ (viết lại file).
- `src/controllers/booking.controller.js`: phần tính giá/coupon/cọc trong `create` (64-198), logic hủy/hoàn (334-394), `updateStatus` (396-448).
- `src/controllers/venue.controller.js`: logic sinh slot/giá (195-232) chuyển sang `shared/pricing.js`.
- `src/controllers/coupon.controller.js`: `applyCoupon` nhận `orderAmount`.
- `src/controllers/admin.controller.js`: 2 công thức doanh thu cũ.
- `public/js/app.js`: các đoạn tính tiền/cọc, modal VNPay giả, tự xác nhận VietQR, nút đổi trạng thái tùy ý.
- `public/js/api.js`: 2 vòng lặp giá, coupon theo `orderAmount`, tự set `PAID`/`REFUNDED`, nhánh cancel luôn hoàn tiền.
- Seed: payment `SUCCESS`, booking `COMPLETED`/`REJECTED`.

---

## 8. Quyết định cần duyệt

| ID | Quyết định | Phương án thay thế |
|---|---|---|
| D1 | Bỏ cọc 30%, thu một lần toàn bộ `totalAmount` | Giữ cọc: cần thêm trạng thái "đã cọc", payment thứ hai cho phần còn lại, hoàn từng phần |
| D2 | Không tự động refund qua VNPay API; `REFUND_PENDING` chờ ADMIN xác nhận | Tích hợp refund API VNPay (ngoài phạm vi, cần merchant profile) |
| D3 | Bỏ `COMPLETED`/`REJECTED`; đánh giá dựa trên giờ kết thúc | Giữ `COMPLETED` như trạng thái terminal phụ |
| D4 | Mọi đơn dùng slot 30 phút, giá theo rule của giờ bắt đầu ô | Hỗ trợ slot 15 phút hoặc giá theo phút (thêm cột billing unit) |
| D5 | Không fallback giá; thiếu rule → 400 | Giữ fallback 150.000 nhưng phải khai báo rule mặc định trong DB |
| D6 | VietQR không có webhook; ADMIN đối chiếu sao kê | Tích hợp Casso/SePay (cần tài khoản, ngoài phạm vi) |

## 9. Tiêu chí nghiệm thu

1. `npm test` pass toàn bộ, có test mới cho pricing/policy/service/VNPay.
2. Không còn `POST /payments/:id/pay`; CUSTOMER gọi confirm/refund đều 403.
3. Callback VNPay thiếu hash → 97; sai hash → 97; sai amount → 04; đúng → PAID một lần, gọi lại → 02 và không nhân đôi notification.
4. Đặt 2 request chồng giờ đồng thời → một thành công, một 409; DB không có 2 booking chồng giờ.
5. Booking `PENDING` quá 15 phút tự thành `EXPIRED`, slot mở lại, payment `FAILED`.
6. Hủy trước 2 giờ: booking `CANCELLED`, payment `REFUND_PENDING` đúng `paid_amount`; ADMIN confirm → `REFUNDED`.
7. Hủy dưới 2 giờ: booking `CANCELLED`, payment giữ `PAID`, `refund_amount = 0`.
8. Không còn phép tính giá/cọc/mã trong `app.js`, `api.js`; grep `0.3`, `150000`, `orderAmount`, `discountPercent` chỉ còn trong `shared/` hoặc service.
9. Doanh thu admin = `SUM(paid_amount - refund_amount)`; đơn demo không còn `SUCCESS`.
10. Mọi số tiền là số nguyên VND; UI và payment row luôn khớp nhau.

## 10. Rủi ro còn lại

- Bridge đồng bộ toàn bộ bảng sau mỗi lần ghi → chậm khi seed lớn; chấp nhận với đồ án, có thể tối ưu sau bằng raw batch.
- `booking_slots` backfill dữ liệu cũ có thể gặp xung đột; migration ghi log và bỏ qua booking trùng, không chặn khởi động.
- Nếu SQL Server chưa chạy, app vẫn fallback mock; cần thêm cảnh báo rõ "đang ở chế độ demo" thay vì im lặng như hiện tại.
- VNPay sandbox cần public URL cho IPN (ngrok/Cloudflare Tunnel) khi test thủ công.
