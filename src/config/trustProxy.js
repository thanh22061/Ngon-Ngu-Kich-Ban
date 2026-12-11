/**
 * Phân giải cấu hình `trust proxy` cho Express từ biến môi trường.
 * - false (mặc định): chạy trực tiếp, không tin header X-Forwarded-For.
 * - "true": tin 1 hop proxy đầu tiên (nginx, Heroku, ...).
 * - số nguyên dương: số hop proxy cụ thể.
 *
 * @param {string|undefined} value
 * @returns {false|number}
 */
function parseTrustProxy(value) {
  if (value === undefined || value === null) return false;

  const normalized = String(value).trim().toLowerCase();
  if (!normalized || normalized === 'false' || normalized === '0') return false;
  if (normalized === 'true') return 1;

  const hops = Number(normalized);
  if (!Number.isInteger(hops) || hops < 1) return false;

  return hops;
}

module.exports = {
  parseTrustProxy,
};
