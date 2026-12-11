const crypto = require('crypto');
const jwt = require('jsonwebtoken');
const { JWT_SECRET } = require('../config/environment');
const ApiError = require('./apiError');

const OTP_TTL_MS = 5 * 60 * 1000;
const MAX_OTP_ATTEMPTS = 5;
const RESEND_COOLDOWN_MS = 60 * 1000;

/**
 * Sinh mã OTP 6 chữ số ngẫu nhiên an toàn bằng crypto.randomInt
 */
function generateOtpCode() {
  return String(crypto.randomInt(0, 1000000)).padStart(6, '0');
}

/**
 * Băm mã OTP bằng SHA-256 trước khi lưu xuống DB
 */
function hashOtp(code) {
  return crypto.createHash('sha256').update(String(code || '').trim()).digest('hex');
}

/**
 * So sánh mã OTP người dùng nhập với hash đã lưu theo thời gian hằng (timingSafeEqual)
 */
function verifyOtpHash(code, expectedHash) {
  if (!code || !expectedHash || typeof expectedHash !== 'string') return false;
  const candidateHash = hashOtp(code);
  const a = Buffer.from(candidateHash, 'utf8');
  const b = Buffer.from(expectedHash, 'utf8');
  if (a.length !== b.length) return false;
  return crypto.timingSafeEqual(a, b);
}

/**
 * Che bớt phần tên email để hiển thị an toàn trên UI (vd: so***@gmail.com)
 */
function maskEmail(email) {
  if (!email || typeof email !== 'string' || !email.includes('@')) return '***';
  const [local, domain] = email.split('@');
  const visibleLen = local.length <= 2 ? 1 : 2;
  return `${local.slice(0, visibleLen)}***@${domain}`;
}

/**
 * Ký JWT tạm thời chỉ dùng cho bước xác minh OTP (không có userId nên không qua được authenticate)
 */
function signPendingToken(userId) {
  return jwt.sign({ pendingUserId: userId, purpose: '2fa_pending' }, JWT_SECRET, { expiresIn: '5m' });
}

/**
 * Giải mã và xác thực JWT tạm thời cho bước 2FA
 */
function verifyPendingToken(token) {
  if (!token || typeof token !== 'string') {
    throw ApiError.unauthorized('Phiên xác minh 2FA không hợp lệ hoặc đã hết hạn');
  }
  let decoded;
  try {
    decoded = jwt.verify(token, JWT_SECRET);
  } catch (_) {
    throw ApiError.unauthorized('Phiên xác minh 2FA không hợp lệ hoặc đã hết hạn');
  }
  if (decoded.purpose !== '2fa_pending' || !decoded.pendingUserId) {
    throw ApiError.unauthorized('Token xác minh 2FA không hợp lệ');
  }
  return { pendingUserId: decoded.pendingUserId };
}

/**
 * Tính số giây cần chờ trước khi được phép gửi lại OTP (cooldown 60s)
 */
function getResendWaitSeconds(sentAt, now = Date.now()) {
  if (!sentAt) return 0;
  const sentTime = new Date(sentAt).getTime();
  if (Number.isNaN(sentTime)) return 0;
  const elapsed = now - sentTime;
  if (elapsed >= RESEND_COOLDOWN_MS) return 0;
  return Math.ceil((RESEND_COOLDOWN_MS - elapsed) / 1000);
}

module.exports = {
  OTP_TTL_MS,
  MAX_OTP_ATTEMPTS,
  RESEND_COOLDOWN_MS,
  generateOtpCode,
  hashOtp,
  verifyOtpHash,
  maskEmail,
  signPendingToken,
  verifyPendingToken,
  getResendWaitSeconds,
};
