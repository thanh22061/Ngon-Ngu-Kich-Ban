/**
 * Chuẩn hóa chuỗi tiếng Việt về chữ thường không dấu (đ -> d).
 * Dùng chung cho tạo slug và chuẩn hóa từ khóa tìm kiếm.
 */
function stripVietnameseAccents(str) {
  return String(str || '')
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/đ/g, 'd');
}

module.exports = {
  stripVietnameseAccents,
};
