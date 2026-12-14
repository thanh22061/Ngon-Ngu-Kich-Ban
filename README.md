# 🏟️ SportZone — Nền Tảng Đặt Sân Thể Thao Trực Tuyến

> **Học phần**: Ngôn ngữ kịch bản — Khoa Công nghệ Thông tin, Trường Đại học Điện Lực (EPU)

## ✨ Tính năng nổi bật
- **Đa dạng môn thể thao & Cụm sân**: Quản lý 20+ cụm sân và ~96 sân con tại Hà Nội cho 5 bộ môn: **Pickleball 🏓, Cầu lông 🏸, Bóng đá mini ⚽, Tennis 🎾, Bóng rổ 🏀**.
- **Bản đồ định vị & Chỉ đường trực quan (Leaflet / OpenStreetMap + Google Maps)**:
  - Ghim vị trí và giá thuê của từng cụm sân trên bản đồ Hà Nội.
  - Định vị GPS người dùng (`Tìm sân gần vị trí của tôi`), tính khoảng cách (`km`) và sắp xếp cụm sân từ gần đến xa.
  - Tích hợp chỉ đường một chạm qua Google Maps.
- **Ma trận đặt sân thời gian thực**:
  - Tra cứu khung giờ trống theo ngày, tự động tính giá giờ thường / giờ vàng cao điểm.
  - Chống trùng lịch đặt sân 100%, áp dụng mã giảm giá theo % (`CHAOBANMOI`) hoặc số tiền cố định (`GIAM50K`).
  - Hỗ trợ thanh toán **VNPay Sandbox**, **VietQR** hoặc **tiền mặt tại sân**; mỗi đơn được giữ chỗ 10 phút (cấu hình bằng biến môi trường `HOLD_MINUTES`). Hủy trước giờ chơi tối thiểu 2 tiếng được hoàn 100% số đã thanh toán (ADMIN xác nhận chuyển hoàn).
- **Phân quyền 2 vai trò (`CUSTOMER`, `ADMIN`)**:
  - **Khách hàng (`CUSTOMER`)**: Tìm kiếm sân, lọc trên bản đồ, đặt lịch, thanh toán VNPay/VietQR, quản lý lịch đặt & đánh giá sân.
  - **Quản trị viên (`ADMIN`)**: Quản lý toàn bộ cụm sân, sân con, bảng giá theo khung giờ, xác nhận thanh toán VietQR/tiền mặt, xác nhận hoàn tiền, phản hồi đánh giá, xem thống kê doanh thu; đồng thời phê duyệt cụm sân mới, quản lý tài khoản người dùng & mã giảm giá toàn hệ thống.

### Luồng trạng thái
- **Booking**: `PENDING → CONFIRMED | CANCELLED | EXPIRED`
- **Payment**: `PENDING → PAID | FAILED`, `PAID → REFUND_PENDING → REFUNDED`
- Giá và số tiền do server tính từ `price_rules` + mã giảm giá; client chỉ hiển thị báo giá `POST /bookings/quote`, không gửi số tiền lên server.
- Công thức giá duy nhất nằm ở `shared/pricing.js` (UMD): cộng từng đoạn khi vắt qua nhiều mức giá, hỗ trợ khung giờ qua nửa đêm, rule theo thứ (Chủ nhật = 0 hoặc 7), rule bị tắt/chồng lấn có priority, tiền là số nguyên VND làm tròn một chỗ.
- VNPay: IPN + return đều xác thực chữ ký, TmnCode và số tiền; xử lý lặp an toàn (idempotent).
- VietQR/tiền mặt: không có webhook, ADMIN đối chiếu sao kê rồi bấm xác nhận.

---

## 🛠️ Công nghệ sử dụng
- **Backend**: Node.js, Express.js, JWT Authentication, Bcryptjs, Multer.
- **Cơ sở dữ liệu**: **Microsoft SQL Server (`.\SQLEXPRESS` — Database: `sportzone_db`)** quản lý trực tiếp qua SQL Server Management Studio (SSMS).
- **Frontend**: HTML5, TailwindCSS, Vanilla JavaScript SPA, Leaflet.js (OpenStreetMap).

---

## 🚀 Hướng dẫn Cài đặt & Chạy dự án

### 1. Cài đặt thư viện
```bash
npm install
```

### 2. Khởi tạo Cơ sở dữ liệu trên Microsoft SQL Server
Mở **SQL Server Management Studio (SSMS)** kết nối tới `.\SQLEXPRESS` và chạy file script duy nhất:
- `prisma/sportzone_sqlserver.sql` — Tự động tạo database `sportzone_db`, 14 bảng dữ liệu, 20 cụm sân, 96 sân con, tọa độ GPS bản đồ, 193 bảng giá và đơn đặt mẫu.

Hoặc chạy bằng lệnh tự động:
```bash
npm run seed
```

> **Nâng cấp từ bản cũ**: khi server khởi động, migration idempotent trong `src/config/migrations.js` tự chuyển các tài khoản role `OWNER` cũ sang `ADMIN`, giữ nguyên `venues.owner_id` và xóa role `OWNER`. Dự án hiện chỉ còn 2 role `CUSTOMER` và `ADMIN`.

### 3. Khởi chạy Server
```bash
npm run dev
```
Truy cập ứng dụng tại: **http://localhost:5000**

### 4. Biến môi trường thanh toán
Sao chép `.env.example` thành `.env` và điền thông tin VNPay Sandbox (không commit giá trị thật):
```
VNP_TMN_CODE=...
VNP_HASH_SECRET=...
VNP_URL=https://sandbox.vnpayment.vn/paymentv2/vpcpay.html
VNP_RETURN_URL=http://localhost:5000/api/v1/payments/vnpay-return
```
Thiếu cấu hình VNPay thì hệ thống vẫn chạy với VietQR/tiền mặt (ADMIN xác nhận tay).

---

## 🔑 Tài khoản Demo
| Vai trò | Email | Mật khẩu |
| :--- | :--- | :--- |
| **Khách hàng (Customer)** | `son.nguyen@gmail.com` | `password123` |
| **Quản trị viên (Admin)** | `admin@sportzone.vn` | `password123` |
| **Quản trị viên cụm sân (Admin)** | `epu.arena@gmail.com` | `password123` |
