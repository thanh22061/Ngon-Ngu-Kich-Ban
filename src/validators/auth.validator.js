const ApiError = require('../utils/apiError');
const { ROLES } = require('../config/roles');
const twoFactor = require('../utils/twoFactor');

const PHONE_REGEX = /^[0-9]{10,11}$/;
const BLOCKED_USER_STATUSES = new Set(['BANNED', 'INACTIVE']);

function isUserBlocked(user) {
  return Boolean(user && BLOCKED_USER_STATUSES.has(user.status));
}

function validateFullName(fullName) {
  if (!fullName || String(fullName).trim().length < 2) {
    throw ApiError.badRequest('Họ và tên phải có tối thiểu 2 ký tự');
  }
  return String(fullName).trim();
}

function validatePhone(phone) {
  if (!phone || !PHONE_REGEX.test(phone)) {
    throw ApiError.badRequest('Số điện thoại phải từ 10 - 11 chữ số');
  }
  return phone;
}

function validateRegister(req, res, next) {
  const { fullName, email, phone, password, role } = req.body;

  try {
    validateFullName(fullName);
  } catch (error) {
    return next(error);
  }

  const emailRegex = /^[a-zA-Z0-9._%+-]+@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,}$/;
  if (!email || !emailRegex.test(String(email).trim())) {
    return next(ApiError.badRequest('Định dạng email không hợp lệ'));
  }

  try {
    validatePhone(phone);
  } catch (error) {
    return next(error);
  }

  if (!password || password.length < 6) {
    return next(ApiError.badRequest('Mật khẩu phải có tối thiểu 6 ký tự'));
  }

  if (role && role !== ROLES.CUSTOMER) {
    return next(ApiError.badRequest('Vai trò đăng ký không hợp lệ (chỉ CUSTOMER)'));
  }

  next();
}

function validateLogin(req, res, next) {
  const { email, password } = req.body;

  if (!email || !password) {
    return next(ApiError.badRequest('Vui lòng nhập đầy đủ Email và Mật khẩu'));
  }

  next();
}

function validateTwoFactorProofBody(body) {
  const parsed = twoFactor.parseTwoFactorProof(body);
  if (parsed.type === 'empty') {
    throw ApiError.badRequest('Vui lòng nhập mã OTP 6 chữ số hoặc mã dự phòng');
  }
  if (parsed.type === 'invalid') {
    throw ApiError.badRequest(
      parsed.reason === 'backup'
        ? 'Định dạng mã dự phòng (backup code) không hợp lệ'
        : 'Vui lòng nhập mã OTP 6 chữ số hoặc mã dự phòng hợp lệ'
    );
  }
}

function validateVerifyTwoFactor(req, res, next) {
  try {
    validateTwoFactorProofBody(req.body);
    next();
  } catch (error) {
    next(error);
  }
}

function validateOtpCode(req, res, next) {
  const raw = String((req.body && (req.body.otp ?? req.body.code)) || '').trim();
  if (!/^\d{6}$/.test(raw)) {
    return next(ApiError.badRequest('Vui lòng nhập mã OTP gồm 6 chữ số'));
  }
  next();
}

function validateDisableTwoFactor(req, res, next) {
  const { password } = req.body || {};
  if (!password || typeof password !== 'string') {
    return next(ApiError.badRequest('Vui lòng nhập mật khẩu hiện tại để tắt 2FA'));
  }
  try {
    validateTwoFactorProofBody(req.body);
    next();
  } catch (error) {
    next(error);
  }
}

function validateRefreshToken(req, res, next) {
  const { refreshToken } = req.body || {};
  if (!refreshToken || typeof refreshToken !== 'string') {
    return next(ApiError.badRequest('Vui lòng cung cấp refreshToken'));
  }
  next();
}

module.exports = {
  isUserBlocked,
  validateFullName,
  validatePhone,
  validateRegister,
  validateLogin,
  validateVerifyTwoFactor,
  validateOtpCode,
  validateDisableTwoFactor,
  validateRefreshToken,
};
