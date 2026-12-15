const jwt = require('jsonwebtoken');
const { JWT_SECRET } = require('../config/environment');
const ApiError = require('../utils/apiError');
const prisma = require('../config/db');
const twoFactor = require('../utils/twoFactor');
const { isUserBlocked } = require('../validators/auth.validator');

function extractBearerToken(req) {
  const authHeader = req.headers && req.headers.authorization;
  if (!authHeader || !authHeader.startsWith('Bearer ')) return null;
  return authHeader.split(' ')[1] || null;
}

async function authenticate(req, res, next) {
  try {
    const token = extractBearerToken(req);
    if (!token) {
      throw ApiError.unauthorized('Vui lòng cung cấp Authorization Token hợp lệ');
    }

    let decoded;
    try {
      decoded = jwt.verify(token, JWT_SECRET);
    } catch (err) {
      throw ApiError.unauthorized('Token không hợp lệ hoặc đã hết hạn');
    }

    const isPending2FA =
      decoded.scope === twoFactor.SCOPE_2FA_PENDING || decoded.purpose === twoFactor.SCOPE_2FA_PENDING;
    const isRefresh = decoded.tokenType === twoFactor.TOKEN_TYPE_REFRESH;

    if (!decoded.userId || isPending2FA || isRefresh) {
      throw ApiError.unauthorized('Token không hợp lệ cho phiên đăng nhập');
    }

    const user = await prisma.user.findUnique({
      where: { id: decoded.userId },
      include: { role: true },
    });

    if (!user || isUserBlocked(user)) {
      throw ApiError.unauthorized('Tài khoản không tồn tại hoặc đã bị khóa');
    }

    // Attach user payload to request
    req.user = {
      id: user.id,
      email: user.email,
      fullName: user.fullName,
      phone: user.phone,
      role: user.role.name, // 'CUSTOMER' hoặc 'ADMIN'
    };

    next();
  } catch (error) {
    next(error);
  }
}

/**
 * Middleware riêng cho bước xác thực 2FA: chỉ chấp nhận tempToken (scope: '2fa_pending')
 * Đọc từ Authorization: Bearer <tempToken> hoặc req.body.tempToken.
 */
function verify2FAToken(req, res, next) {
  try {
    const token = extractBearerToken(req) || (req.body && req.body.tempToken);
    const { pendingUserId } = twoFactor.verifyPendingToken(token);
    req.pendingUserId = pendingUserId;
    next();
  } catch (error) {
    next(error);
  }
}

/**
 * Xác thực tùy chọn cho endpoint hỗ trợ cả khách vãng lai và user đăng nhập.
 * Nếu không có Authorization header -> req.user = null và cho đi qua.
 * Nếu có Authorization header -> kiểm tra JWT nghiêm ngặt (sai/hết hạn trả 401).
 */
async function optionalAuthenticate(req, res, next) {
  const authHeader = req.headers.authorization;
  if (!authHeader) {
    req.user = null;
    return next();
  }
  return authenticate(req, res, next);
}

authenticate.optionalAuthenticate = optionalAuthenticate;
authenticate.verify2FAToken = verify2FAToken;
module.exports = authenticate;
