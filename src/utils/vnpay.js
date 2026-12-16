const crypto = require('crypto');
const { BASE_URL } = require('../config/environment');
const { GMT7_OFFSET_MINUTES } = require('../../shared/pricing');

/**
 * Tiện ích VNPay: dựng URL và xác thực chữ ký HMAC-SHA512.
 * Không hard-code secret; caller truyền từ env.
 */
function encodeValue(value) {
  return encodeURIComponent(String(value)).replace(/%20/g, '+');
}

function sortedQuery(data) {
  return Object.keys(data)
    .filter((key) => key !== 'vnp_SecureHash' && key !== 'vnp_SecureHashType')
    .filter((key) => data[key] !== undefined && data[key] !== null && data[key] !== '')
    .sort()
    .map((key) => `${key}=${encodeValue(data[key])}`)
    .join('&');
}

function signData(data, secret) {
  if (!secret) throw new Error('Thiếu VNP_HASH_SECRET');
  return crypto.createHmac('sha512', secret).update(Buffer.from(sortedQuery(data), 'utf-8')).digest('hex');
}

function safeEqual(left, right) {
  const a = Buffer.from(String(left || '').toLowerCase(), 'utf-8');
  const b = Buffer.from(String(right || '').toLowerCase(), 'utf-8');
  if (a.length === 0 || a.length !== b.length) return false;
  return crypto.timingSafeEqual(a, b);
}

function verifySignature(query, secret) {
  const secureHash = query && query.vnp_SecureHash;
  if (!secureHash || !secret) return false;
  const expected = signData(query, secret);
  return safeEqual(expected, secureHash);
}

function formatVnpayDate(date) {
  const d = date ? new Date(date) : new Date();
  const pad = (n) => String(n).padStart(2, '0');
  // VNPay dùng giờ GMT+7 bất kể TZ máy chủ
  const gmt7 = new Date(d.getTime() + GMT7_OFFSET_MINUTES * 60 * 1000);
  return (
    `${gmt7.getUTCFullYear()}${pad(gmt7.getUTCMonth() + 1)}${pad(gmt7.getUTCDate())}` +
    `${pad(gmt7.getUTCHours())}${pad(gmt7.getUTCMinutes())}${pad(gmt7.getUTCSeconds())}`
  );
}

function buildPaymentUrl(options) {
  const opts = options || {};
  if (!opts.secret) throw new Error('Thiếu VNP_HASH_SECRET');
  if (!opts.tmnCode) throw new Error('Thiếu VNP_TMN_CODE');
  const amount = Number(opts.amount);
  if (!Number.isFinite(amount) || amount <= 0) throw new Error('Số tiền VNPay không hợp lệ');

  const params = {
    vnp_Version: '2.1.0',
    vnp_Command: 'pay',
    vnp_TmnCode: opts.tmnCode,
    vnp_Locale: opts.locale || 'vn',
    vnp_CurrCode: 'VND',
    vnp_TxnRef: opts.txnRef,
    vnp_OrderInfo: opts.orderInfo || `Thanh toan don ${opts.txnRef}`,
    vnp_OrderType: opts.orderType || 'other',
    vnp_Amount: Math.round(amount * 100),
    vnp_ReturnUrl: opts.returnUrl || `${BASE_URL}/api/v1/payments/vnpay-return`,
    vnp_IpAddr: opts.ipAddr || '127.0.0.1',
    vnp_CreateDate: formatVnpayDate(opts.createdAt),
  };
  if (opts.expiresAt) {
    params.vnp_ExpireDate = formatVnpayDate(opts.expiresAt);
  }

  const secureHash = signData(params, opts.secret);
  const url = opts.url || 'https://sandbox.vnpayment.vn/paymentv2/vpcpay.html';
  return `${url}?${sortedQuery(params)}&vnp_SecureHash=${secureHash}`;
}

module.exports = {
  encodeValue,
  sortedQuery,
  signData,
  verifySignature,
  safeEqual,
  formatVnpayDate,
  buildPaymentUrl,
};
