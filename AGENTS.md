# Quy tắc dự án SportZone

Stack: Node.js/Express (CommonJS), SQL Server qua src/config/db.js (SqlServerBridge gọi sqlcmd, KHÔNG dùng Prisma Client, KHÔNG dùng prisma migrate, KHÔNG có transaction thật), SPA Vanilla JS trong public/. Chỉ có 2 role: CUSTOMER và ADMIN. Trả lời và viết comment bằng tiếng Việt.

## Chống lặp code (bắt buộc)

1. Mỗi quy tắc nghiệp vụ chỉ viết ở MỘT nơi. Trước khi viết hàm mới, grep xem đã có hàm tương tự chưa; có thì tái sử dụng hoặc mở rộng.

2. Module dùng chung backend + frontend đặt trong shared/ dạng UMD (require() ở Node, &lt;script&gt; ở trình duyệt), Express mount static tại /shared. Không copy logic sang public/js/api.js; mock trong api.js chỉ là lớp lưu trữ giả và phải gọi các hàm trong shared/.

3. Bố cục:

   - shared/pricing.js: calculatePrice(...)

   - shared/paymentPolicy.js: hằng số trạng thái, bảng chuyển trạng thái hợp lệ, HOLD\_MINUTES, chính sách hủy/hoàn, calculateRefund(...)

   - src/services/paymentService.js: markPaid, markFailed, requestRefund, confirmRefund. Mọi đường dẫn (VNPay IPN/return, admin xác nhận VietQR/tiền mặt) đều gọi các hàm này, không tự set trạng thái.

   - src/services/bookingService.js: createBooking, cancelBooking(bookingId, actor, reason), expireStaleBookings

   - src/services/notificationService.js: notify(userId, type, params), template tập trung

   - src/utils/dbHelpers.js: updateWhereStatus(table, id, expectedStatus, data) trả về số dòng ảnh hưởng

   - src/middleware/ensureBookingAccess: chủ đơn hoặc ADMIN

   - src/config/migrations.js: các bước migration idempotent, dùng chung cho self-heal trong $connect() và script chạy tay; file seed SQL không lặp lại ALTER

   - src/config/roles.js: ROLES = { CUSTOMER, ADMIN }

4. Controller chỉ: validate input -&gt; gọi service -&gt; trả response. Không chứa nghiệp vụ.

5. Hằng số (trạng thái, tên role, số giờ hoàn, phương thức thanh toán) khai báo một lần và import; cấm hard-code 'PENDING', 'PAID', 'ADMIN'... rải rác.

6. Frontend: cấm tự viết lại công thức giá, chính sách hoàn tiền, kiểm tra trạng thái; chỉ gọi window.SZPricing và window.SZPaymentPolicy. Các khối UI dùng chung (hiển thị giá, badge trạng thái, đếm ngược, hộp thoại lỗi 400/403/409/410) là một helper dùng lại, không copy theo màn hình.

7. Khi làm lại một module: xóa code cũ ngay khi bản mới chạy, không để hai phiên bản song song.

8. Cuối mỗi nhiệm vụ: tự rà bằng grep, liệt kê và gộp mọi đoạn code lặp (logic giống nhau ở >= 2 nơi) trước khi báo cáo xong.

## Quy trình làm việc

- Luôn đọc và báo cáo trước (grep, liệt kê file + dòng), dừng chờ xác nhận, rồi mới sửa.

- Migration SQL phải idempotent; sửa đồng thời file seed và self-heal trong $connect() nếu thêm cột.

- Số tiền là số nguyên VND; server tính và lưu, không tin số tiền từ client. Múi giờ nghiệp vụ là GMT+7.

- Không bao giờ log hoặc hard-code secret (VNPay, SMTP, JWT); dùng biến môi trường và cập nhật .env.example.

- Sau mỗi nhiệm vụ: chạy npm test, giữ các test cũ pass, thêm test cho phần mới (node:test, thư mục tests/).

- Output cuối: danh sách file đổi, quyết định đã tự đưa ra, chỗ cần kiểm tra thủ công.

## Tài liệu

- Nhiệm vụ lớn: spec lưu ở docs/superpowers/specs/&lt;yyyy-mm-dd&gt;-&lt;tên&gt;.md, kế hoạch ở docs/superpowers/plans/ (cùng quy ước với spec 2FA và auth hardening đã có).

- Làm xong: cập nhật README (role, luồng thanh toán, biến env) và prisma/schema.prisma cho khớp SQL.