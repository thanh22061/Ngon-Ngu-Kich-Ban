/**
 * Sinh mã đơn đặt sân ngẫu nhiên duy nhất
 * e.g. "SZ-20261103-8271"
 */
function generateBookingCode() {
  const dateStr = new Date().toISOString().slice(0, 10).replace(/-/g, '');
  const randomNum = Math.floor(1000 + Math.random() * 9000);
  return `SZ-${dateStr}-${randomNum}`;
}

module.exports = {
  generateBookingCode,
};
