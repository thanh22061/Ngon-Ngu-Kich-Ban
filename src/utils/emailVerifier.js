const dns = require('node:dns').promises;
const ApiError = require('./apiError');

const EMAIL_REGEX = /^[a-zA-Z0-9._%+-]+@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,}$/;

// Các domain giả, mẫu, nội bộ hoặc không có hộp thư thật
const BLOCKED_DOMAINS = new Set([
  'example.com',
  'example.org',
  'example.net',
  'test.com',
  'localhost',
  'invalid',
  'sportzone.vn',
]);

const BLOCKED_TLD_SUFFIXES = ['.test', '.example', '.invalid', '.localhost', '.local'];
const MX_LOOKUP_TIMEOUT_MS = 3000;

function extractDomain(email) {
  const normalized = String(email || '').trim().toLowerCase();
  if (!EMAIL_REGEX.test(normalized)) return null;
  const atIndex = normalized.lastIndexOf('@');
  return atIndex !== -1 ? normalized.slice(atIndex + 1) : null;
}

function isPlausibleRealEmail(email) {
  const domain = extractDomain(email);
  if (!domain) return false;
  if (BLOCKED_DOMAINS.has(domain)) return false;
  if (BLOCKED_TLD_SUFFIXES.some((suffix) => domain.endsWith(suffix))) return false;
  return true;
}

async function resolveMxWithTimeout(domain, resolveMxFn, timeoutMs = MX_LOOKUP_TIMEOUT_MS) {
  let timer = null;
  try {
    return await Promise.race([
      resolveMxFn(domain),
      new Promise((_, reject) => {
        timer = setTimeout(() => {
          const err = new Error('DNS_TIMEOUT');
          err.code = 'ETIMEOUT';
          reject(err);
        }, timeoutMs);
      }),
    ]);
  } finally {
    if (timer) clearTimeout(timer);
  }
}

/**
 * Kiểm tra email có phải email thật có thể nhận thư hay không:
 * 1. Định dạng hợp lệ & không thuộc domain giả/demo/nội bộ
 * 2. Domain có bản ghi DNS MX thật (nếu lỗi DNS tạm thời thì không chặn oan)
 */
async function verifyRealEmail(email, deps = {}) {
  const domain = extractDomain(email);
  if (!domain) {
    return { valid: false, reason: 'INVALID_FORMAT' };
  }
  if (!isPlausibleRealEmail(email)) {
    return { valid: false, reason: 'BLOCKED_DOMAIN' };
  }

  const resolveMxFn = deps.resolveMx || dns.resolveMx.bind(dns);
  try {
    const records = await resolveMxWithTimeout(domain, resolveMxFn, deps.timeoutMs);
    if (!Array.isArray(records) || records.length === 0) {
      return { valid: false, reason: 'NO_MX_RECORD' };
    }
    return { valid: true, reason: 'OK' };
  } catch (err) {
    const code = err && err.code;
    if (code === 'ENOTFOUND' || code === 'ENODATA' || code === 'ENOTIMP') {
      return { valid: false, reason: 'NO_MX_RECORD' };
    }
    // Lỗi mạng tạm thời (EAI_AGAIN, ETIMEOUT, SERVFAIL) -> giữ nguyên kết quả hợp lệ về cú pháp
    return { valid: true, reason: 'DNS_UNAVAILABLE' };
  }
}

async function assertRealEmail(email, deps = {}) {
  const result = await verifyRealEmail(email, deps);
  if (!result.valid) {
    throw ApiError.badRequest('Email không chính xác');
  }
  return result;
}

module.exports = {
  BLOCKED_DOMAINS,
  isPlausibleRealEmail,
  verifyRealEmail,
  assertRealEmail,
};
