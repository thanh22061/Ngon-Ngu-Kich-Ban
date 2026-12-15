const crypto = require('crypto');
const bcrypt = require('bcryptjs');
const jwt = require('jsonwebtoken');
const {
  JWT_SECRET,
  JWT_ACCESS_EXPIRES_IN,
  JWT_REFRESH_SECRET,
  JWT_REFRESH_EXPIRES_IN,
} = require('../config/environment');
const ApiError = require('./apiError');

const OTP_TTL_MS = 5 * 60 * 1000;
const MAX_OTP_ATTEMPTS = 5;
const RESEND_COOLDOWN_MS = 60 * 1000;
const BACKUP_CODE_COUNT = 8;
const BACKUP_CODE_BCRYPT_ROUNDS = 10;
const SCOPE_2FA_PENDING = '2fa_pending';
const TOKEN_TYPE_ACCESS = 'access';
const TOKEN_TYPE_REFRESH = 'refresh';

/**
 * Sinh mã OTP 6 chữ số ngẫu nhiên an toàn bằng crypto.randomInt
 */
function generateOtpCode() {
  return String(crypto.randomInt(0, 1000000)).padStart(6, '0');
}

/**
 * Băm chuỗi (OTP hoặc refresh token) bằng SHA-256
 */
function hashToken(value) {
  return crypto.createHash('sha256').update(String(value || '').trim()).digest('hex');
}

/**
 * So sánh chuỗi đầu vào với SHA-256 hash theo thời gian hằng (timingSafeEqual)
 */
function verifyTokenHash(value, expectedHash) {
  if (!value || !expectedHash || typeof expectedHash !== 'string') return false;
  const candidateHash = hashToken(value);
  const a = Buffer.from(candidateHash, 'utf8');
  const b = Buffer.from(expectedHash, 'utf8');
  if (a.length !== b.length) return false;
  return crypto.timingSafeEqual(a, b);
}

/**
 * Băm mã OTP bằng SHA-256 trước khi lưu xuống DB
 */
function hashOtp(code) {
  return hashToken(code);
}

/**
 * So sánh mã OTP người dùng nhập với hash đã lưu theo thời gian hằng (timingSafeEqual)
 */
function verifyOtpHash(code, expectedHash) {
  return verifyTokenHash(code, expectedHash);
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
 * Ký Access Token (JWT ngắn hạn dùng cho các API đã xác thực)
 */
function signAccessToken(userId) {
  return jwt.sign({ userId, tokenType: TOKEN_TYPE_ACCESS }, JWT_SECRET, {
    expiresIn: JWT_ACCESS_EXPIRES_IN,
  });
}

/**
 * Ký Refresh Token (JWT dài hạn dùng riêng cho endpoint /auth/refresh)
 */
function signRefreshToken(userId) {
  const jti = crypto.randomBytes(16).toString('hex');
  return jwt.sign({ userId, tokenType: TOKEN_TYPE_REFRESH, jti }, JWT_REFRESH_SECRET, {
    expiresIn: JWT_REFRESH_EXPIRES_IN,
  });
}

/**
 * Giải mã và xác thực Refresh Token
 */
function verifyRefreshToken(token) {
  if (!token || typeof token !== 'string') {
    throw ApiError.unauthorized('Refresh token không hợp lệ hoặc đã hết hạn');
  }
  let decoded;
  try {
    decoded = jwt.verify(token, JWT_REFRESH_SECRET);
  } catch (_) {
    throw ApiError.unauthorized('Refresh token không hợp lệ hoặc đã hết hạn');
  }
  if (decoded.tokenType !== TOKEN_TYPE_REFRESH || !decoded.userId) {
    throw ApiError.unauthorized('Refresh token không hợp lệ');
  }
  return decoded;
}

/**
 * Ký JWT tạm thời chỉ dùng cho bước xác minh 2FA (hạn 5 phút, scope: '2fa_pending')
 */
function signPendingToken(userId) {
  return jwt.sign(
    { pendingUserId: userId, scope: SCOPE_2FA_PENDING, purpose: SCOPE_2FA_PENDING },
    JWT_SECRET,
    { expiresIn: '5m' }
  );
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
  const hasValidScope = decoded.scope === SCOPE_2FA_PENDING || decoded.purpose === SCOPE_2FA_PENDING;
  if (!hasValidScope || !decoded.pendingUserId || decoded.userId) {
    throw ApiError.unauthorized('Token xác minh 2FA không hợp lệ');
  }
  return { pendingUserId: decoded.pendingUserId };
}

/**
 * Chuẩn hóa backup code về dạng 8 ký tự hex in hoa (bỏ khoảng trắng và dấu gạch nối)
 */
function normalizeBackupCode(code) {
  return String(code || '')
    .trim()
    .toUpperCase()
    .replace(/[\s-]+/g, '');
}

/**
 * Kiểm tra định dạng backup code hợp lệ (8 ký tự hex, có hoặc không có dấu '-')
 */
function isValidBackupCodeFormat(code) {
  return /^[A-F0-9]{8}$/.test(normalizeBackupCode(code));
}

/**
 * Chuẩn hóa và phân loại bằng chứng 2FA ({ otp, code, backupCode }) ở một chỗ duy nhất
 * @returns {{ type: 'backup' | 'otp' | 'empty' | 'invalid', value: string }}
 */
function parseTwoFactorProof(body = {}) {
  const { otp, code, backupCode } = body || {};
  const rawBackup = backupCode !== undefined && backupCode !== null ? String(backupCode).trim() : '';
  const rawCode = String(otp ?? code ?? '').trim();

  if (rawBackup) {
    return isValidBackupCodeFormat(rawBackup)
      ? { type: 'backup', value: rawBackup }
      : { type: 'invalid', value: rawBackup, reason: 'backup' };
  }

  if (!rawCode) {
    return { type: 'empty', value: '' };
  }

  if (/^\d{6}$/.test(rawCode)) {
    return { type: 'otp', value: rawCode };
  }

  if (isValidBackupCodeFormat(rawCode)) {
    return { type: 'backup', value: rawCode };
  }

  return { type: 'invalid', value: rawCode, reason: 'any' };
}

/**
 * Sinh danh sách backup code dùng 1 lần (trả plaintext để hiển thị 1 lần và bản hash bcrypt để lưu DB)
 */
async function generateBackupCodes(count = BACKUP_CODE_COUNT) {
  const plainCodes = [];
  const hashedRecords = [];
  const seen = new Set();

  while (plainCodes.length < count) {
    const raw = crypto.randomBytes(4).toString('hex').toUpperCase();
    if (seen.has(raw)) continue;
    seen.add(raw);
    const formatted = `${raw.slice(0, 4)}-${raw.slice(4)}`;
    const hash = await bcrypt.hash(raw, BACKUP_CODE_BCRYPT_ROUNDS);
    plainCodes.push(formatted);
    hashedRecords.push({ hash, used: false });
  }

  return { plainCodes, hashedRecords };
}

/**
 * Kiểm tra và tiêu thụ 1 backup code (đánh dấu used = true nếu hợp lệ)
 */
async function consumeBackupCode(inputCode, serializedCodes) {
  const normalized = normalizeBackupCode(inputCode);
  if (!/^[A-F0-9]{8}$/.test(normalized) || !serializedCodes) {
    return { matched: false, updatedSerialized: serializedCodes || null };
  }

  let records;
  try {
    records = typeof serializedCodes === 'string' ? JSON.parse(serializedCodes) : serializedCodes;
  } catch (_) {
    return { matched: false, updatedSerialized: null };
  }

  if (!Array.isArray(records)) {
    return { matched: false, updatedSerialized: null };
  }

  let matchedIndex = -1;
  for (let i = 0; i < records.length; i += 1) {
    const item = records[i];
    if (!item || item.used || typeof item.hash !== 'string') continue;
    const isMatch = await bcrypt.compare(normalized, item.hash);
    if (isMatch) {
      matchedIndex = i;
      break;
    }
  }

  if (matchedIndex === -1) {
    return { matched: false, updatedSerialized: JSON.stringify(records) };
  }

  const nextRecords = records.map((item, idx) =>
    idx === matchedIndex ? { ...item, used: true } : item
  );
  return { matched: true, updatedSerialized: JSON.stringify(nextRecords) };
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
  BACKUP_CODE_COUNT,
  SCOPE_2FA_PENDING,
  TOKEN_TYPE_ACCESS,
  TOKEN_TYPE_REFRESH,
  generateOtpCode,
  hashToken,
  verifyTokenHash,
  hashOtp,
  verifyOtpHash,
  maskEmail,
  signAccessToken,
  signRefreshToken,
  verifyRefreshToken,
  signPendingToken,
  verifyPendingToken,
  normalizeBackupCode,
  isValidBackupCodeFormat,
  parseTwoFactorProof,
  generateBackupCodes,
  consumeBackupCode,
  getResendWaitSeconds,
};
