const jwt = require('jsonwebtoken');
const { JWT_SECRET } = require('../config/environment');
const ApiError = require('../utils/apiError');
const prisma = require('../config/db');

async function authenticate(req, res, next) {
  try {
    const authHeader = req.headers.authorization;
    if (!authHeader || !authHeader.startsWith('Bearer ')) {
      throw ApiError.unauthorized('Vui lòng cung cấp Authorization Token hợp lệ');
    }

    const token = authHeader.split(' ')[1];
    let decoded;
    try {
      decoded = jwt.verify(token, JWT_SECRET);
    } catch (err) {
      throw ApiError.unauthorized('Token không hợp lệ hoặc đã hết hạn');
    }

    if (!decoded.userId || decoded.purpose === '2fa_pending') {
      throw ApiError.unauthorized('Token không hợp lệ cho phiên đăng nhập');
    }

    const user = await prisma.user.findUnique({
      where: { id: decoded.userId },
      include: { role: true },
    });

    if (!user || user.status === 'BANNED' || user.status === 'INACTIVE') {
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
module.exports = authenticate;
