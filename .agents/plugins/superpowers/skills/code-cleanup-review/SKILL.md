---
name: code-cleanup-review
description: Rà soát code rác (dead code, import/require/biến không dùng, file mồ côi, code bị comment, console.log/debugger sót lại, dependency thừa) và code lặp (duplicate logic, copy-paste, hằng số lặp) trong dự án Node.js + JavaScript. Dùng khi người dùng yêu cầu dọn dẹp, review chất lượng, tìm code thừa/trùng lặp, hoặc refactor giảm trùng lặp.
---

# Code Cleanup Review (Node.js + JavaScript)

Rà soát code rác và code lặp, báo cáo có bằng chứng, chỉ sửa khi được xác nhận.

## Nguyên tắc

1. **Báo cáo trước, sửa sau.** Không xóa/sửa gì ở bước rà soát. Chỉ thực hiện sau khi người dùng đồng ý.
2. **Mọi phát hiện phải có bằng chứng**: đường dẫn file + số dòng + lý do (ví dụ: kết quả grep không có nơi nào tham chiếu).
3. **Không đoán.** Nếu không chắc là code thừa, xếp vào mức "Cần xác nhận".
4. **Không đụng vào** `node_modules`, `dist`, `build`, `coverage`, `public/vendor`, `uploads`, file generated/minified, migration, seed cố định, lockfile.
5. Mỗi lần sửa chỉ gói trong một nhóm thay đổi nhỏ, chạy lại test/kiểm tra sau mỗi nhóm.
6. JavaScript không có type check lúc biên dịch, nên **rủi ro xóa nhầm cao hơn TypeScript**: bắt buộc kiểm tra chéo ở Bước 4 trước khi kết luận.

## Quy trình

### Bước 1: Xác định phạm vi
- Nếu người dùng chỉ định thư mục/module thì chỉ quét đó, nếu không thì quét thư mục mã nguồn chính (`src/`, hoặc `routes/`, `controllers/`, `models/`, `services/`, `middlewares/`, `utils/`, `public/js/` tùy dự án).
- Đọc `package.json` (kiểm tra `"type": "module"` hay CommonJS, scripts, dependencies), `.eslintrc*`/`eslint.config.js`, `jsconfig.json` (nếu có), `.env.example` để biết stack và rule hiện có.
- Xác định kiểu module đang dùng: CommonJS (`require`/`module.exports`) hay ES Modules (`import`/`export`) để chọn đúng cách grep.

### Bước 2: Chạy công cụ tự động (ưu tiên `npx`, không cài global)
- Biến/import/tham số không dùng: `npx eslint . --rule '{"no-unused-vars":"warn","no-undef":"warn","no-unreachable":"warn","no-empty":"warn","no-console":"warn","no-debugger":"warn"}'` (nếu chưa có cấu hình ESLint, thêm `--no-eslintrc` với ESLint 8, hoặc dùng file cấu hình tạm với ESLint 9)
- File, export, dependency không dùng: `npx knip`
- Dependency thừa/thiếu: `npx depcheck`
- Code lặp: `npx jscpd src --min-lines 6 --min-tokens 50 --ignore "**/*.spec.js,**/*.test.js,**/node_modules/**,**/dist/**"`
- Có `jsconfig.json` và muốn kiểm tra thêm: `npx tsc --noEmit --allowJs --checkJs --noUnusedLocals` (chỉ để tham khảo, thường nhiều nhiễu)

Nếu công cụ lỗi hoặc không chạy được, ghi rõ trong báo cáo và chuyển sang rà soát thủ công bằng grep/đọc code.

### Bước 3: Rà soát thủ công
**Code rác**
- `require`/`import`, biến, tham số, hàm, class, method không được tham chiếu
- File/module không được `require`/`import` ở đâu (kể cả file route, middleware, model, util, script trong `package.json`)
- `module.exports`/`export` không có nơi dùng
- Code bị comment out, khối `if (false)`, nhánh không thể chạy tới, code sau `return`/`throw`
- `console.log`, `console.error` debug, `debugger`, `TODO/FIXME` cũ, dữ liệu mock/hardcode, token/URL localhost sót lại
- Route Express, event Socket.io (`socket.on`/`emit`), API endpoint không còn client nào gọi
- Middleware đã định nghĩa nhưng chưa `app.use`/gắn vào route
- Field trong schema/model/bảng DB không còn code nào đọc hoặc ghi
- Biến môi trường trong `.env.example`/code không được dùng, hoặc được dùng nhưng thiếu trong `.env.example`
- Script trong `package.json` trỏ tới file không tồn tại
- Dependency trong `package.json` không được import/require
- Phía frontend JS thuần: hàm global trong `<script>` không được gọi từ HTML (`onclick=...`) hay JS khác, class/id CSS-JS không còn khớp, file `.js`/`.css` không được nhúng

**Code lặp**
- Hàm/khối logic giống nhau hoặc gần giống (validate, format, map dữ liệu, xử lý lỗi, try/catch, phân trang, query lặp)
- Handler/controller lặp cấu trúc, chỉ khác tên model hoặc field
- Middleware kiểm tra quyền/xác thực viết lại nhiều nơi
- Câu query/SQL/aggregation lặp trong nhiều service/route
- Magic number/string, hằng số, message lỗi, mã trạng thái lặp
- Đoạn gọi API (`fetch`/`axios`), thao tác DOM, render HTML lặp ở frontend
- Logic trùng giữa frontend và backend (validation, enum, công thức tính giá/thời gian)
- Hàm tiện ích (`formatDate`, `formatCurrency`, `debounce`...) khai báo lại ở nhiều file

### Bước 4: Kiểm tra chéo trước khi kết luận "không dùng"
Với mỗi ứng viên, grep toàn repo theo tên (kể cả file `.html`, `.json`, `.env`, cấu hình, test, docs, script npm). Kiểm tra thêm các cách tham chiếu gián tiếp thường gặp trong JS:
- `require(variable)`, `import(variable)`, đường dẫn ghép chuỗi, `fs.readdirSync` + tự động nạp route/model
- Truy cập động theo key: `obj[name]`, `controller[action]`, `services[type]`
- Tên event/route/handler tham chiếu bằng chuỗi (Socket.io, EventEmitter, `router.use('/x', ...)`)
- Gắn trong HTML: `onclick="tenHam()"`, `<script src=...>`, `data-*` attribute
- Biến được gán vào `global`, `window`, `process.env`, `app.locals`, `req`/`res` (middleware gắn thêm thuộc tính)
- `package.json`: scripts, `bin`, `main`, `exports`, hook như `pre`/`post`
- Cấu hình công cụ ngoài code (PM2, Docker, CI, nginx, ESLint, Jest/Mocha)
- Mongoose/Sequelize: hook, virtual, method gọi ngầm, populate theo tên field

### Bước 5: Xuất báo cáo

Dùng đúng cấu trúc sau:

```
# Báo cáo rà soát code

## Tóm tắt
- Phạm vi: ...
- Công cụ đã chạy: ...
- Số phát hiện: An toàn xóa X | Cần xác nhận Y | Code lặp Z

## 1. Code rác — an toàn để xóa
| # | File:dòng | Loại | Bằng chứng |
|---|-----------|------|------------|

## 2. Code rác — cần xác nhận
| # | File:dòng | Loại | Vì sao chưa chắc |
|---|-----------|------|------------------|

## 3. Code lặp
| # | Các vị trí | Mức độ giống | Đề xuất (tên hàm/module dùng chung, đặt ở đâu) |
|---|------------|--------------|-----------------------------------------------|

## 4. Dependency thừa
...

## Thứ tự xử lý đề xuất
1. Xóa nhóm an toàn → chạy lại app + test
2. Gộp code lặp theo thứ tự ít rủi ro đến nhiều
3. Nhóm cần xác nhận (hỏi người dùng)
```

### Bước 6: Thực hiện (chỉ khi người dùng đồng ý)
1. Làm theo từng nhóm nhỏ, theo thứ tự trong báo cáo.
2. Khi gộp code lặp: tạo hàm/module dùng chung (ví dụ trong `utils/`, `helpers/`, `middlewares/`), thay toàn bộ nơi dùng, giữ nguyên hành vi và kiểu module hiện có (CommonJS hoặc ESM), không thêm tính năng mới.
3. Sau mỗi nhóm: chạy `npx eslint .`, test hiện có (`npm test` nếu có), kiểm tra app khởi động được (`node --check <file>` cho file đã sửa, hoặc `npm start`/`npm run dev` rồi gọi thử các route liên quan). Nếu lỗi thì hoàn tác nhóm đó và báo lại.
4. Khi xóa dependency: gỡ bằng `npm uninstall <tên>`, không sửa tay lockfile.
5. Kết thúc bằng bản tóm tắt: file đã sửa, số dòng giảm, kết quả lint/test/khởi động app.

## Những điều cần tránh
- Không xóa hàng loạt chỉ dựa vào kết quả công cụ mà không kiểm chứng (ESLint/knip dễ báo nhầm với `require` động, route tự nạp, hàm gọi từ HTML).
- Không đổi tên/di chuyển file ngoài phạm vi gộp code lặp.
- Không "tối ưu", chuyển sang TypeScript, hay viết lại logic khi chỉ được yêu cầu dọn dẹp.
- Không đổi kiểu module (CommonJS ↔ ESM) hay phiên bản Node khi dọn dẹp.
- Không gộp những đoạn trông giống nhau nhưng khác ý nghĩa nghiệp vụ (trùng ngẫu nhiên). Nếu nghi ngờ, ghi vào "Cần xác nhận".