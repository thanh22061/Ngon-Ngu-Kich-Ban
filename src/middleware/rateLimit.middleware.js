const { rateLimit } = require('express-rate-limit');

/**
 * Tạo middleware giới hạn số request theo IP.
 * @param {{ windowMs: number, max: number, message: string }} options
 */
function createLimiter({ windowMs, max, message }) {
  return rateLimit({
    windowMs,
    limit: max,
    standardHeaders: true,
    legacyHeaders: false,
    message: { success: false, statusCode: 429, message },
  });
}

const authLimiter = createLimiter({
  windowMs: 15 * 60 * 1000,
  max: 30,
  message: 'Quá nhiều lần đăng nhập, vui lòng thử lại sau 15 phút',
});

const otpLimiter = createLimiter({
  windowMs: 15 * 60 * 1000,
  max: 20,
  message: 'Quá nhiều yêu cầu OTP, vui lòng thử lại sau 15 phút',
});

module.exports = {
  createLimiter,
  authLimiter,
  otpLimiter,
};
