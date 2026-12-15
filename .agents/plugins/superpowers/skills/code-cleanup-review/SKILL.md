---
name: code-cleanup-review
description: Rà soát code rác (dead code, import/biến không dùng, file mồ côi, code bị comment, console.log/debug sót lại, dependency thừa) và code lặp (duplicate logic, copy-paste, hằng số/type lặp). Dùng khi người dùng yêu cầu dọn dẹp, review chất lượng, tìm code thừa/trùng lặp, hoặc refactor giảm trùng lặp.
---

# Code Cleanup Review

Rà soát code rác và code lặp, báo cáo có bằng chứng, chỉ sửa khi được xác nhận.

## Nguyên tắc

1. **Báo cáo trước, sửa sau.** Không xóa/sửa gì ở bước rà soát. Chỉ thực hiện sau khi người dùng đồng ý.
2. **Mọi phát hiện phải có bằng chứng**: đường dẫn file + số dòng + lý do (ví dụ: kết quả grep không có nơi nào tham chiếu).
3. **Không đoán.** Nếu không chắc là code thừa, xếp vào mức "Cần xác nhận".
4. **Không đụng vào** `node_modules`, `dist`, `build`, `.next`, `coverage`, file generated, migration, lockfile.
5. Mỗi lần sửa chỉ gói trong một nhóm thay đổi nhỏ, build/test lại sau mỗi nhóm.

## Quy trình

### Bước 1: Xác định phạm vi
- Nếu người dùng chỉ định thư mục/module thì chỉ quét đó, nếu không thì quét `src/`.
- Đọc `package.json`, `tsconfig.json`, cấu hình ESLint để biết stack và rule hiện có.

### Bước 2: Chạy công cụ tự động (nếu có thể, ưu tiên `npx`, không cài global)
- Import/biến không dùng: `npx eslint . --rule '{"@typescript-eslint/no-unused-vars":"warn","no-unused-vars":"warn"}'` hoặc `npx tsc --noEmit --noUnusedLocals --noUnusedParameters`
- Export, file, dependency không dùng: `npx knip`
- Dependency thừa/thiếu: `npx depcheck`
- Code lặp: `npx jscpd src --min-lines 6 --min-tokens 50 --ignore "**/*.spec.ts,**/*.test.*,**/dist/**"`

Nếu công cụ lỗi hoặc không chạy được, ghi rõ trong báo cáo và chuyển sang rà soát thủ công bằng grep/đọc code.

### Bước 3: Rà soát thủ công
**Code rác**
- Import, biến, tham số, hàm, class, method private không được tham chiếu
- File/module/component không được import ở đâu
- Export không có nơi dùng (lưu ý: controller, provider, decorator, DTO của framework có thể được dùng gián tiếp qua DI/reflection, không kết luận vội)
- Code bị comment out, khối `if (false)`, nhánh không thể chạy tới
- `console.log`, `debugger`, `TODO/FIXME` cũ, dữ liệu mock/hardcode sót lại
- Endpoint, route, event socket, schema field không còn client/service nào dùng
- Dependency trong `package.json` không được import

**Code lặp**
- Hàm/khối logic giống nhau hoặc gần giống (validate, format, map dữ liệu, xử lý lỗi, query lặp)
- Component/hook React lặp cấu trúc, chỉ khác props
- DTO/interface/type khai báo lặp nhiều nơi
- Magic number/string, hằng số, message lỗi lặp
- Query/aggregation lặp trong nhiều service
- Logic trùng giữa frontend và backend (validation, enum, type)

### Bước 4: Kiểm tra chéo trước khi kết luận "không dùng"
Với mỗi ứng viên, grep toàn repo theo tên (kể cả chuỗi, file cấu hình, test, docs). Kiểm tra thêm: dynamic import, tham chiếu bằng string (tên provider, tên event, tên route), decorator/reflection, public API của thư viện.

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
1. Xóa nhóm an toàn → build + test
2. Gộp code lặp theo thứ tự ít rủi ro đến nhiều
3. Nhóm cần xác nhận (hỏi người dùng)
```

### Bước 6: Thực hiện (chỉ khi người dùng đồng ý)
1. Làm theo từng nhóm nhỏ, theo thứ tự trong báo cáo.
2. Khi gộp code lặp: tạo hàm/module dùng chung, thay toàn bộ nơi dùng, giữ nguyên hành vi, không thêm tính năng mới.
3. Sau mỗi nhóm chạy `npx tsc --noEmit`, lint và test hiện có. Nếu lỗi thì hoàn tác nhóm đó và báo lại.
4. Kết thúc bằng bản tóm tắt: file đã sửa, số dòng giảm, kết quả build/test.

## Những điều cần tránh
- Không xóa hàng loạt chỉ dựa vào kết quả công cụ mà không kiểm chứng.
- Không đổi tên/di chuyển file ngoài phạm vi gộp code lặp.
- Không "tối ưu" hay viết lại logic khi chỉ được yêu cầu dọn dẹp.
- Không gộp những đoạn trông giống nhau nhưng khác ý nghĩa nghiệp vụ (trùng ngẫu nhiên). Nếu nghi ngờ, ghi vào "Cần xác nhận".