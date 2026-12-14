# Plan: Chatbot Tư Vấn Đặt Sân SportZone

Ngày: 2026-12-14  
Spec: `docs/superpowers/specs/2026-12-14-chatbot-tu-van-dat-san.md`

Quy ước mỗi task: **Viết test trước (`node:test`) -> Viết code -> Chạy `npm test` -> Commit riêng**.

---

## Task 1: Cấu hình env & Middleware auth tùy chọn + rate limit
- **Files**:
  - `.env.example` (thêm các biến `LLM_*`, `CHAT_*`)
  - `src/middleware/auth.middleware.js` (thêm `optionalAuthenticate`)
  - `src/middleware/rateLimit.middleware.js` (thêm `chatLimiter`)
  - `tests/chatMiddleware.test.js`
- **Verify**: `npm test`

## Task 2: `src/services/llmClient.js`
- **Files**:
  - `src/services/llmClient.js` (adapter `gemini` mặc định + `anthropic`, timeout, retry 1 lần, không log key)
  - `tests/llmClient.test.js` (mock `fetch`, test timeout, retry, không lộ key)
- **Verify**: `npm test`

## Task 3: `src/services/chatContext.js`
- **Files**:
  - `src/services/chatContext.js` (system prompt tĩnh + cache danh mục công khai từ DB & `shared/paymentPolicy.js`, giới hạn kích thước, bọc `<data>`)
  - `tests/chatContext.test.js`
- **Verify**: `npm test`

## Task 4: `src/services/chatTools.js`
- **Files**:
  - `src/services/chatTools.js` (tool chỉ đọc: `searchVenues`, `getVenueDetail`, `checkAvailability`, `quotePrice`, `getPolicies`, `getMyBookings`, `getBookingStatus`, `getAdminSummary`)
  - `tests/chatTools.test.js` (khách vãng lai bị chặn tool cá nhân, `getMyBookings` luôn lấy `userId` từ JWT dù prompt ép, `getAdminSummary` từ chối `CUSTOMER`, prompt injection trong mô tả sân không gọi tool ngoài ý muốn)
- **Verify**: `npm test`

## Task 5: `src/services/chatService.js`
- **Files**:
  - `src/services/chatService.js` (lưu `src/data/chat_sessions.json`, quản lý phiên user & vãng lai, phân quyền 404, khóa phiên 409, `clientMessageId` chống trùng, tóm tắt/cắt lịch sử theo `CHAT_MAX_CONTEXT_CHARS`, fallback khi LLM lỗi, hạn mức ngày `CHAT_DAILY_LIMIT`, dọn phiên hết hạn `CHAT_SESSION_TTL_DAYS`)
  - `tests/chatService.test.js` (đầy đủ các case bảo mật, đồng thời, trùng lặp, lỗi LLM, hạn mức, dọn phiên)
- **Verify**: `npm test`

## Task 6: Routes & Controller `/api/v1/chat` + Job dọn phiên
- **Files**:
  - `src/controllers/chat.controller.js`
  - `src/routes/chat.routes.js`
  - `src/routes/index.js` (mount `/chat`)
  - `src/server.js` (khởi động job dọn phiên định kỳ nếu cần)
  - `tests/chatRoutes.test.js`
- **Verify**: `npm test`

## Task 7: Giao diện Frontend (`public/`)
- **Files**:
  - `public/js/chatWidget.js` (render an toàn, escape HTML chống XSS, Markdown tối thiểu, link nội bộ, danh sách phiên, gợi ý nhanh, gửi lại khi lỗi, chống bấm đúp, thông báo `"Chatbot cần kết nối server"` khi offline)
  - `public/index.html` & `public/js/app.js` (gắn widget)
  - `tests/chatRender.test.js` (test hàm render escape `<script>`)
- **Verify**: `npm test`
