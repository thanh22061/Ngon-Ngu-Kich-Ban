const prisma = require('../config/db');
const ApiError = require('../utils/apiError');
const { ROLES } = require('../config/roles');

/**
 * Chủ đơn hoặc ADMIN. Dùng chung cho mọi endpoint đọc/ghi theo bookingId.
 * Cho phép truyền sẵn booking để tránh đọc lại DB.
 */
async function ensureBookingAccess(req, res, next) {
  try {
    const rawId = req.params.bookingId || req.params.id;
    const bookingId = Number(rawId);
    if (!Number.isFinite(bookingId)) {
      return next(ApiError.badRequest('Mã đơn đặt sân không hợp lệ'));
    }

    const booking =
      req.booking ||
      (await prisma.booking.findUnique({
        where: { id: bookingId },
        include: { payment: true },
      }));

    if (!booking) {
      return next(ApiError.notFound('Không tìm thấy đơn đặt sân'));
    }

    const isAdmin = req.user && req.user.role === ROLES.ADMIN;
    if (!isAdmin && booking.userId !== (req.user && req.user.id)) {
      return next(ApiError.forbidden('Bạn không có quyền truy cập đơn đặt sân này'));
    }

    req.booking = booking;
    return next();
  } catch (error) {
    return next(error);
  }
}

module.exports = ensureBookingAccess;
