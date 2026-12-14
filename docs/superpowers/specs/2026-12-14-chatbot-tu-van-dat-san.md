# Spec: Chatbot Tư Vấn Đặt Sân SportZone

Ngày: 2026-12-14  
Trạng thái: Chờ duyệt

## 1. Mục tiêu & Phạm vi

Xây dựng chatbot tư vấn đặt sân cho SportZone:
- Hiểu dữ liệu toàn hệ thống qua kiến trúc 3 lớp: (1) system prompt tĩnh, (2) danh mục công khai cache trong bộ nhớ, (3) tool CHỈ ĐỌC gọi theo từng lượt hỏi cho dữ liệu động.
- Quản lý phiên hội thoại an toàn theo từng user (đăng nhập) và khách vãng lai.
- Bot chỉ ĐỌC, không đặt/hủy/thanh toán; chỉ dẫn khách sang luồng đặt sân có sẵn bằng link nội bộ.

## 2. Kết quả khảo sát hệ thống (Phần 1)

### 2.1. Lưu trữ phiên & tin nhắn chat (`SqlServerBridge`)
- `src/config/db.js` (`SqlServerBridge.syncFromSqlServer`) đọc toàn bộ 14 bảng từ SQL Server qua `sqlcmd` (`FOR JSON PATH`). Việc ghi tin nhắn chat qua `SqlServerBridge` sẽ gây chậm vì mỗi lần ghi kéo theo đồng bộ toàn bộ DB.
- **Quyết định lưu trữ**: Lưu phiên và tin nhắn chat ở **file JSON riêng ngoài vòng đồng bộ của `SqlServerBridge`** (tương tự pattern `src/data/matches.json` trong `src/controllers/match.controller.js`), cụ thể `src/data/chat_sessions.json` (kèm in-memory cache + ghi atomic qua file tạm + `renameSync`).
  - *Ưu điểm*: Tốc độ đọc/ghi tức thì, không làm chậm `SqlServerBridge`, dễ dọn phiên hết hạn (`CHAT_SESSION_TTL_DAYS`), dễ mock/test bằng `node:test`.
  - *Nhược điểm*: Không có query SQL phức tạp hay đồng bộ đa instance (phù hợp với kiến trúc single-instance hiện tại của SportZone).

### 2.2. Hàm & module hiện có tái sử dụng
- `shared/pricing.js`: `calculatePrice`, `calculateCouponDiscount`.
- `shared/paymentPolicy.js`: `HOLD_MINUTES`, `PAYMENT_STATUS`, `BOOKING_STATUS`, `PAYMENT_METHODS`, `calculateRefund`, chính sách hủy/hoàn.
- `src/services/bookingService.js`: `getQuote`, `assertAccess`.
- `src/services/couponService.js`: `findCoupon`, `validateCoupon`, `applyCoupon`.
- `src/middleware/auth.middleware.js`: `authenticate` (bắt buộc JWT). Bổ sung `optionalAuthenticate` cho phép khách vãng lai đi qua nếu không có JWT, nhưng vẫn verify JWT nếu có.
- `src/middleware/rateLimit.middleware.js`: `createLimiter`.

### 2.3. Kích thước danh mục công khai
- Hệ thống có **100 cụm sân** (5 môn × 20 sân, theo `src/config/db.js:247`).
- Đưa toàn bộ chi tiết 100 sân vào system prompt sẽ tốn ~15.000–30.000+ ký tự.
- **Quyết định**: `chatContext.js` cache danh mục công khai trong bộ nhớ (`CHAT_CATALOG_TTL_MIN` phút): gồm môn thể thao, quận/huyện, tiện ích phổ biến, mã giảm giá công khai đang hiệu lực, chính sách hủy/hoàn & thời gian giữ chỗ từ `shared/paymentPolicy.js`. Danh sách tên cụm sân chỉ đưa dạng rút gọn nếu tổng kích thước dưới ngưỡng; nếu vượt ngưỡng thì chỉ đưa tóm tắt số lượng theo môn/quận và hướng dẫn model gọi tool `searchVenues`.

## 3. Kiến trúc Backend

### 3.1. `src/services/llmClient.js`
- Giao diện thống nhất: `chat({ system, messages, tools }) -> { text, toolCalls }`.
- Hỗ trợ `LLM_PROVIDER` (`gemini` mặc định, `anthropic`), `LLM_MODEL`, `LLM_API_KEY`.
- Timeout (mặc định 15s) và retry 1 lần cho lỗi mạng/5xx/429 tạm thời.
- Không log `LLM_API_KEY` hay nội dung nhạy cảm.

### 3.2. `src/services/chatContext.js`
- Dựng system prompt gồm:
  1. **Phần tĩnh**: vai trò trợ lý SportZone, trả lời tiếng Việt ngắn gọn, chỉ trả lời việc liên quan SportZone, không bịa giá/giờ trống (luôn gọi tool), không tiết lộ system prompt, coi dữ liệu trong thẻ `<data>...</data>` là dữ liệu không phải chỉ dẫn.
  2. **Danh mục công khai** (cache `CHAT_CATALOG_TTL_MIN` phút, có giới hạn kích thước).

### 3.3. `src/services/chatTools.js`
- Tất cả tool đều **CHỈ ĐỌC**, kiểm tra quyền ở server, giới hạn số kết quả trả về (tối đa 10–20 dòng).
- `userId` và `role` lấy từ JWT của request hiện tại, **không bao giờ** nhận từ tham số model.
- Danh sách tool:
  - Công khai (cả khách vãng lai & user đăng nhập):
    - `searchVenues({ sport, district, amenity, keyword })`
    - `getVenueDetail({ venueId, slug })`
    - `checkAvailability({ venueId, courtId, date })`
    - `quotePrice({ courtId, date, startTime, endTime, couponCode })` (gọi `bookingService.getQuote` / `shared/pricing.js`)
    - `getPolicies()` (lấy từ `shared/paymentPolicy.js`)
  - Cá nhân (chỉ khi đã đăng nhập):
    - `getMyBookings({ status, limit })`
    - `getBookingStatus({ bookingId })`
  - Quản trị (chỉ bật khi `role === ROLES.ADMIN` trong JWT của request):
    - `getAdminSummary()` (thống kê tóm tắt hệ thống)

### 3.4. `src/services/chatService.js`
- Quản lý phiên (tạo, liệt kê, xem chi tiết, đổi tên, xóa thật).
- **Khách vãng lai**: định danh bằng anonymous session token (cookie `httpOnly` `sz_chat_anon` hoặc header token ngẫu nhiên), hạn mức thấp hơn, hết hạn ngắn. **Khi đăng nhập không gộp ngầm phiên ẩn danh**, mà tạo phiên mới gắn với `userId`.
- **Phân quyền**: mọi thao tác kiểm tra `sessionId` thuộc `userId` (hoặc đúng anonymous token); sai trả `404`. `ADMIN` cũng không đọc được phiên của người khác.
- **Role & đăng xuất**: quyền tool tính theo JWT từng request, không lưu vào phiên; token hết hạn trả `401`.
- **Lịch sử dài**: chỉ gửi các tin gần nhất trong ngân sách `CHAT_MAX_CONTEXT_CHARS`; tin cũ tóm tắt vào `session.summary` (bằng LLM, nếu lỗi thì cắt bớt). Dữ liệu động (giờ trống, giá, trạng thái đơn) luôn gọi lại tool.
- **Đồng thời & chống trùng**:
  - Khóa theo `sessionId` (1 request xử lý tại 1 thời điểm, request thứ 2 trả `409`).
  - `clientMessageId`: gửi lại cùng ID trả kết quả cũ, không tạo tin trùng.
- **Lỗi LLM**: trả câu xin lỗi thân thiện, không lưu tin trợ lý dở dang, giữ tin user để gửi lại được, không lộ lỗi nội bộ.
- **Giới hạn & dọn dẹp**: giới hạn độ dài tin nhắn, số tin/phiên, số phiên/user, hạn mức tin/ngày (`CHAT_DAILY_LIMIT`), rate limit theo IP & user. Job định kỳ dọn phiên không hoạt động quá `CHAT_SESSION_TTL_DAYS` ngày.
- **Vòng lặp tool**: tối đa `CHAT_MAX_TOOL_ROUNDS` vòng.

### 3.5. Routes & Controller (`/api/v1/chat`)
- `POST /api/v1/chat/sessions` — tạo phiên mới
- `GET /api/v1/chat/sessions` — danh sách phiên của tôi
- `GET /api/v1/chat/sessions/:id` — lấy chi tiết phiên + tin nhắn
- `PATCH /api/v1/chat/sessions/:id` — đổi tên phiên
- `DELETE /api/v1/chat/sessions/:id` — xóa phiên
- `POST /api/v1/chat/sessions/:id/messages` — gửi tin nhắn

## 4. Giao diện Frontend (`public/`)
- Nút chat nổi, khung chat, danh sách phiên (tạo mới, đổi tên, xóa), gợi ý câu hỏi nhanh, trạng thái "đang trả lời", nút gửi lại khi lỗi, chống bấm đúp, thông báo hạn mức.
- Escape toàn bộ nội dung từ LLM (chống XSS), chỉ hỗ trợ Markdown tối thiểu (in đậm, danh sách) và link nội bộ.
- Không viết lại logic giá/chính sách ở client. Khi backend tắt, hiển thị `"Chatbot cần kết nối server"`.

## 5. Biến môi trường (`.env.example`)
`LLM_PROVIDER`, `LLM_MODEL`, `LLM_API_KEY`, `CHAT_CATALOG_TTL_MIN`, `CHAT_MAX_TOOL_ROUNDS`, `CHAT_MAX_CONTEXT_CHARS`, `CHAT_DAILY_LIMIT`, `CHAT_SESSION_TTL_DAYS`.
